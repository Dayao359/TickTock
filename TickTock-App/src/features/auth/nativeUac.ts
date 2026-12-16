import { t as tr } from '@/shared/i18n';
import { fetch } from 'expo/fetch';
import { activeServer, serverUnavailable } from '@/shared/config/server';
import { workspaceGeneration } from '@/features/local/context';
import { apiClient } from '@/shared/api/client';
import type { ApiResponse } from '@/shared/api/types';
import { establishUacSession } from './uac';
import { usernameRule } from './username';

// Only the independently configured UAC receives credentials. Never use a URL supplied by a form or an API response.
function pinnedIssuer() {
  const issuer = activeServer().issuer;
  if (!issuer || serverUnavailable()) throw Error(tr('此安装包未配置账号中心。'));
  return issuer;
}
type Start = { proof: string; state: string; authorizationUrl: string };
type Challenge = { id: string; type: string; error?: { code?: string } };
type Reply = { error?: string; request?: string; authorization_code?: string; challenges?: Challenge[]; auth_session?: string };
export type NextStep = { type: 'totp' | 'verify_email'; transaction: Start; session: string; challenge: Challenge };
const errors: Record<string,string> = {
  rate_limited: '发送次数较多，请稍后再试。', invalid_email: '请输入有效的邮箱地址。',
  invalid_code: '验证码错误或已过期。', invalid_profile: '请检查用户名和密码，或使用已有账号登录。',
  invalid_username: usernameRule, username_taken: '该用户名已被使用，请换一个。',
  password_policy: '密码未达到账号中心的要求。', access_denied: '登录未成功，请检查账号或稍后再试。',
  recovery_unavailable: '账号中心暂未开放应用内找回密码，请稍后再试。',
};

async function post(path: string, fields: Record<string, string>): Promise<Reply> {
  const epoch = workspaceGeneration;
  const issuer = pinnedIssuer();
  const base = new URL(issuer);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && base.hostname === '127.0.0.1')) throw Error(tr("账号中心地址无效。"));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(issuer + path, {
      method: 'POST', credentials: 'omit', redirect: 'error', signal: controller.signal,
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    });
    if (response.status === 404 && path.startsWith('/ticktock-registration/recovery/')) throw Error(tr(errors.recovery_unavailable));
    if (!response.headers.get('content-type')?.includes('application/json')) throw Error(tr("账号中心暂不可用。"));
    const result = (await response.json()) as Reply;
    if (!response.ok && !(result.error === 'insufficient_authorization' && result.auth_session && result.challenges?.length))
      throw Error(tr(errors[result.error || ''] || '') || tr("账号中心暂时无法完成请求，请稍后重试。"));
    if (epoch !== workspaceGeneration) throw Error(tr("工作区已切换"));
    return result;
  } finally { clearTimeout(timer); }
}

const challenge = (fields: Record<string,string>) => post('/native-auth/challenge', fields);
function answer(step: Reply, c: Challenge, fields: Record<string,string>) {
  if (!step.auth_session || !c.id) throw Error(tr("登录已过期，请重试。"));
  return challenge({ client_id: 'ticktock-mobile', auth_session: step.auth_session, challenge_type: c.type, challenge_id: c.id, ...fields });
}

async function finish(tx: Start, result: Reply): Promise<NextStep | null> {
  if (result.authorization_code) {
    await establishUacSession(tx.proof, tx.state, result.authorization_code, pinnedIssuer());
    return null;
  }
  const next = result.challenges?.[0];
  if (next?.error) throw Error(tr("登录信息有误，请核对后重试。"));
  if ((next?.type === 'totp' || next?.type === 'verify_email') && result.auth_session)
    return { type: next.type, transaction: tx, challenge: next, session: result.auth_session };
  throw Error(tr("账号还有待完成的安全操作，请前往账号中心查看。"));
}

// This handshake contains no username or password. A form can prepare it while the user types.
export async function prepareNativeLogin() {
  const issuer = pinnedIssuer();
  const { data: tx } = await apiClient.post<ApiResponse<Start>>('/auth/uac/mobile/start', {}, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  const url = new URL(tx.authorizationUrl);
  if (url.origin + url.pathname !== issuer + '/protocol/openid-connect/auth' || url.searchParams.get('client_id') !== 'ticktock-mobile')
    throw Error(tr("登录配置不一致。"));
  const fields: Record<string,string> = {};
  for (const key of ['client_id','scope','code_challenge','code_challenge_method','nonce','response_type'])
    fields[key] = url.searchParams.get(key) || '';
  if (!fields.code_challenge || fields.code_challenge_method !== 'S256' || !fields.nonce) throw Error(tr("登录请求无效。"));
  const initial = await challenge(fields);
  const userStep = initial.challenges?.find(c => c.type === 'username');
  if (!userStep) throw Error(tr("账号中心未启用原生登录。"));
  return { tx, initial, userStep };
}

export async function nativeLogin(email: string, password: string, prepared?: Awaited<ReturnType<typeof prepareNativeLogin>>): Promise<NextStep | null> {
  const { tx, initial, userStep } = prepared ?? await prepareNativeLogin();
  const identified = await answer(initial, userStep, { username: email });
  const pass = identified.challenges?.find(c => c.type === 'password');
  if (!pass) throw Error(tr("请核对登录信息。"));
  return finish(tx, await answer(identified, pass, { password }));
}
export async function answerNativeCode(next: NextStep, value: string) {
  const result = await answer({ auth_session: next.session }, next.challenge, { [next.type === 'totp' ? 'totp' : 'code']: value });
  return finish(next.transaction, result);
}
export async function sendNativeCode(email: string) {
  const data = await post('/ticktock-registration/code', { email });
  if (!data.request) throw Error(tr("未能发送验证码，请稍后重试。"));
  return data.request;
}
export async function createNativeAccount(request: string, username: string, password: string, code: string) {
  await post('/ticktock-registration/complete', { request, username, password, code });
}

export async function requestPasswordReset(email: string) {
  const data = await post('/ticktock-registration/recovery/code', { email });
  if (!data.request) throw Error(tr("未能申请验证码，请稍后重试。"));
  return data.request;
}

export async function completePasswordReset(request: string, code: string, password: string) {
  await post('/ticktock-registration/recovery/complete', { request, code, password });
}
