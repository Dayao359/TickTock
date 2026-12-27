import { requireOptionalNativeModule } from 'expo';
import { AiError, decode, decodeModels, type Disabled, payload, validModel } from './sandbox';
import { decodePlan, preparePlan, type PlanItem } from './plan';

export type Connection = { base: string; model: string; key: string };
export type Endpoint = Omit<Connection, 'key'>;
type Transport = {
  send(id: string, base: string, key: string, payload: string): Promise<{ status: number; body: string }>;
  cancel(id: string): void;
};
const bridge = requireOptionalNativeModule<Transport>('TickTockAiTransport');
export const providerAvailable = !!bridge;
let serial = 0;

export function normalizeBase(input: string) {
  const base = input.trim().replace(/\/+$/, '').replace(/\/(?:chat\/completions|models)$/i, '');
  const match = /^https:\/\/([a-z0-9.-]+)(?::([0-9]{1,5}))?((?:\/[a-z0-9_.~-]+)*)$/i.exec(base);
  if (!match || base.length > 400) throw new AiError('请填写 HTTPS 服务地址，不要附带密钥、参数或片段。');
  const [, host, port, path] = match;
  if (!/^[a-z0-9.-]+\.[a-z]{2,63}$/i.test(host) || /\.(?:local|localhost|internal|lan|home)$/i.test(host) ||
    host.split('.').some(part => !part || part.length > 63 || part.startsWith('-') || part.endsWith('-')) ||
    (port && (+port > 65535 || +port < 1)) || path.split('/').some(x => x === '.' || x === '..'))
    throw new AiError('仅支持公网 HTTPS 域名，请检查地址和端口。');
  return 'https://' + host.toLowerCase() + (port && +port !== 443 ? ':' + Number(port) : '') + path;
}

export function connection(input: Connection, saved?: Connection, requireModel = true): Connection {
  const base = normalizeBase(input.base);
  const model = input.model.trim();
  if (requireModel && !validModel(model)) throw new AiError('请填写有效的模型 ID，或从模型列表中选择。');
  const key = input.key.trim() || (saved?.base === base ? saved.key : '');
  if (!/^[!-~]{1,2048}$/.test(key)) throw new AiError('请填写此地址对应的 API Key，不需要 Bearer 前缀。');
  return { base, model, key };
}

function failure(status: number) {
  if (status === -2) return '不允许访问此地址，请使用公网 HTTPS 域名。';
  if (status === -3) return '证书验证失败，已中止连接。';
  if (status === -4) return '响应过大或含敏感信息，已拦截。';
  if (status === -5 || status === 408 || status === 504) return '请求超时，请稍后再试。';
  if (status >= 300 && status < 400) return '已阻止服务重定向，请填写最终 API 地址。';
  if (status === 401 || status === 403) return '鉴权失败，请检查密钥和模型权限。';
  if (status === 429) return '请求过于频繁或额度不足。';
  if (status === 404) return '未找到接口或模型，请核对地址路径和模型名称。';
  if (status >= 400 && status < 500) return '服务拒绝了请求，请确认模型支持 Chat Completions。';
  if (status >= 500) return '模型服务暂不可用，请稍后重试。';
  return '网络连接失败，请检查地址和网络。';
}

async function request(config: Connection, data: string, signal: AbortSignal) {
  if (!bridge) throw new AiError('当前安装包不支持隔离网络请求。');
  if (signal.aborted) throw new AiError('已取消。');
  const id = String(++serial);
  const cancel = () => bridge.cancel(id);
  signal.addEventListener('abort', cancel);
  try {
    const response = await bridge.send(id, config.base, config.key, data);
    if (signal.aborted) throw new AiError('已取消。');
    if (response.status !== 200) throw new AiError(failure(response.status));
    return response.body;
  } catch (e) {
    if (e instanceof AiError) throw e;
    // Transport exceptions may contain headers or URLs. Never surface or log them.
    throw new AiError(failure(-1));
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

export async function fetchModels(config: Connection, signal: AbortSignal) {
  return decodeModels(await request(config, '', signal));
}

export async function testConnection(config: Connection, signal: AbortSignal) {
  const text = '只输出这个 JSON 对象，不要解释：{"kind":"list","title":"Test"}';
  const data = JSON.stringify({ model: config.model, stream: false, messages: [{ role: 'user', content: text }] });
  const draft = decode(await request(config, data, signal), {}, new Date());
  if (draft.kind !== 'list' || draft.title !== 'Test') throw new AiError('已连接，但模型未通过结构化响应测试。');
}

export async function propose(config: Connection, input: string, disabled: Disabled, signal: AbortSignal) {
  const now = new Date();
  const response = await request(config, payload(config.model, input, disabled, now), signal);
  return decode(response, disabled, now, input);
}

export async function proposePlan(config: Connection, input: string, disabled: Disabled, signal: AbortSignal): Promise<PlanItem[]> {
  const plan = preparePlan(input, disabled, new Date());
  if (!plan.text) return decodePlan(plan);
  const data = payload(config.model, plan.text, disabled, plan.now, plan.limit);
  const response = await request(config, data, signal);
  return decodePlan(plan, response);
}
