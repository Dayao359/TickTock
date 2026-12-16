import { Router, type Response } from 'express';
import { z } from 'zod';
import { authLimiter } from '../middleware/rateLimiter';
import { requireAjax } from '../middleware/requireAjax';
import { desktopClientId, finishLogin, readTransaction, startLogin } from '../services/uac';
import { AppError } from '../utils/AppError';
import { asyncHandler } from '../utils/asyncHandler';
import { setLoginPrompt, setRefreshCookie } from '../utils/refreshCookie';
import { success } from '../utils/response';

const router = Router();
router.use(requireAjax, authLimiter);
const cookieName = 'tt_desktop_login';
const cookie = () => ({
  httpOnly: true, secure: !['development', 'test'].includes(process.env.NODE_ENV || ''),
  sameSite: 'strict' as const, path: '/api/v1/auth/uac/desktop',
});
const challengePath = '/native-auth/challenge';
const challengeSchema = z.object({ type: z.string(), id: z.string(), error: z.unknown().optional() });
const replySchema = z.object({
  request: z.string().optional(), authorization_code: z.string().optional(), auth_session: z.string().optional(),
  challenges: z.array(challengeSchema).optional(), error: z.string().optional(),
});
type Reply = z.infer<typeof replySchema>;
const errors: Record<string, string> = {
  rate_limited: '操作过于频繁，请稍后再试', invalid_email: '邮箱格式无效', invalid_code: '验证码错误或已过期',
  invalid_profile: '请检查用户名和密码', invalid_username: '用户名限 1 至 6 个汉字、字母、数字或下划线',
  username_taken: '用户名已被使用', password_policy: '新密码未达到账号安全要求',
  access_denied: '登录信息有误，请重新登录',
};
const unavailable = () => new AppError(503, '账号服务暂时不可用，请稍后重试', 'UAC_UNAVAILABLE');
const invalid = () => new AppError(400, '登录信息有误或验证已过期，请重新登录', 'UAC_FLOW');

async function post(path: string, fields: Record<string, string>): Promise<Reply> {
  const issuer = process.env.UAC_ISSUER;
  if (!issuer) throw unavailable();
  const url = new URL(issuer.replace(/\/$/, '') + path);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1' && process.env.NODE_ENV === 'test')) throw unavailable();
  let response: globalThis.Response;
  let data: Reply;
  try {
    response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json' }, body: new URLSearchParams(fields),
    });
    data = replySchema.parse(await response.json());
  } catch { throw unavailable(); }
  if (response.ok || (path === challengePath && data.error === 'insufficient_authorization' && data.auth_session && data.challenges?.length)) return data;
  if (response.status >= 500 || response.status === 404) throw unavailable();
  throw new AppError(response.status === 429 ? 429 : 400, errors[data.error || ''] || '账号服务未能完成请求，请检查输入后重试', 'UAC_REQUEST');
}

function answer(step: Reply, type: string, fields: Record<string, string>) {
  const c = step.challenges?.find(item => item.type === type);
  if (!step.auth_session || !c || c.error) throw invalid();
  return post(challengePath, { client_id: desktopClientId(), auth_session: step.auth_session, challenge_id: c.id, challenge_type: type, ...fields });
}

async function respond(res: Response, proof: string, reply: Reply, ip: string) {
  const tx = readTransaction(proof);
  if (tx.target !== 'desktop') throw invalid();
  if (reply.authorization_code) {
    const session = await finishLogin(tx, new URLSearchParams({
      code: reply.authorization_code, state: tx.state, iss: process.env.UAC_ISSUER!,
    }), ip);
    if (!('user' in session)) throw invalid();
    res.clearCookie(cookieName, cookie());
    setRefreshCookie(res, 'USER', session.refreshToken, session.refreshExpiresAt);
    setLoginPrompt(res, 'USER', false);
    res.json(success({ accessToken: session.accessToken, user: session.user }));
    return;
  }
  const c = reply.challenges?.[0];
  if (!reply.auth_session || !c || !['verify_email', 'totp'].includes(c.type)) throw invalid();
  res.cookie(cookieName, proof, { ...cookie(), maxAge: 600000 });
  res.json(success({ type: c.type, challenge: c.id, session: reply.auth_session, retry: Boolean(c.error) }));
}

router.post('/login', asyncHandler(async (req, res) => {
  const { account, password } = z.object({ account: z.string().trim().min(1).max(254), password: z.string().min(1).max(1024) }).parse(req.body);
  const { authorizationUrl, proof } = await startLogin('desktop');
  const params = new URL(authorizationUrl).searchParams;
  const fields: Record<string, string> = { client_id: desktopClientId() };
  for (const key of ['scope', 'response_type', 'code_challenge', 'code_challenge_method', 'nonce']) fields[key] = params.get(key)!;
  const first = await post(challengePath, fields);
  const passwordStep = await answer(first, 'username', { username: account });
  await respond(res, proof, await answer(passwordStep, 'password', { password }), req.ip || 'unknown');
}));

router.post('/verify', asyncHandler(async (req, res) => {
  const { type, challenge, session, code } = z.object({
    type: z.enum(['verify_email', 'totp']), challenge: z.string().min(1).max(512),
    session: z.string().min(1).max(16384), code: z.string().regex(/^\d{4,12}$/),
  }).parse(req.body);
  const proof = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1) || '';
  if (readTransaction(proof).target !== 'desktop') throw invalid();
  const result = await post(challengePath, { client_id: desktopClientId(), challenge_id: challenge, challenge_type: type,
    auth_session: session, [type === 'totp' ? 'totp' : 'code']: code });
  await respond(res, proof, result, req.ip || 'unknown');
}));

for (const operation of ['register', 'recover'] as const) {
  const path = operation === 'register' ? '/ticktock-registration' : '/ticktock-registration/recovery';
  router.post('/' + operation + '/code', asyncHandler(async (req, res) => {
    const fields = z.object({ email: z.string().trim().email().max(254) }).parse(req.body);
    const { request } = await post(path + '/code', fields);
    if (!request) throw unavailable();
    res.json(success({ request }));
  }));
  router.post('/' + operation + '/complete', asyncHandler(async (req, res) => {
    const base = z.object({ request: z.string().min(1).max(512), code: z.string().regex(operation === 'register' ? /^\d{8}$/ : /^\d{4,12}$/), password: z.string().min(8).max(256) });
    const fields = operation === 'register' ? base.extend({ username: z.string().trim().min(1).max(12) }).parse(req.body) : base.parse(req.body);
    await post(path + '/complete', fields);
    res.json(success({ complete: true }));
  }));
}
router.use((err: unknown, _req: import('express').Request, res: Response, next: import('express').NextFunction) => {
  if (err instanceof z.ZodError) {
    res.status(400).json({ success: false, error: { code: 'UAC_INPUT', message: '请检查账号、密码或验证码格式' } });
    return;
  }
  next(err);
});
export default router;
