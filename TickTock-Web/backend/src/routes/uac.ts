import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../utils/AppError';
import { requireAjax } from '../middleware/requireAjax';
import { authLimiter } from '../middleware/rateLimiter';
import { success } from '../utils/response';
import { needsLoginPrompt, setLoginPrompt, setRefreshCookie } from '../utils/refreshCookie';
import { nativeSession, sendUserSession } from '../utils/userSession';
import { finishLogin, readTransaction, startLogin, usingUac, webOrigin } from '../services/uac';
import desktopUac from './desktopUac';

const router = Router();
const flowPath = '/api/v1/auth/uac/callback';
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV !== 'test', sameSite: 'lax' as const, path: flowPath });
const flowCookie = (state: string) => 'tt_oidc_' + state;
router.use((_req,res,next) => { res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}); next(); });
router.use('/desktop', desktopUac);

router.get('/provider', (_req, res) => {
  const issuer = process.env.UAC_ISSUER;
  res.json(success(usingUac() && issuer
    ? { mode: 'uac', accountUrl: issuer.replace(/\/$/, '') + '/account/#/security/signingin' }
    : { mode: 'local' }));
});

router.get('/start', authLimiter, asyncHandler(async (req,res) => {
  const target = req.query.target === 'admin' ? 'admin' : 'user';
  const { authorizationUrl, proof, state } = await startLogin(target, needsLoginPrompt(req, target === 'admin' ? 'ADMIN' : 'USER'));
  res.cookie(flowCookie(state), proof, { ...cookieOptions(), maxAge: 600000 });
  const destination = new URL(authorizationUrl);
  if (target === 'user' && req.query.display === 'touch') destination.searchParams.set('display', 'touch');
  res.redirect(destination.href);
}));

router.get('/callback', authLimiter, asyncHandler(async (req,res) => {
  const params = new URL(req.originalUrl, webOrigin()).searchParams;
  const state = params.get('state') || '';
  if (!/^[\w-]{22,128}$/.test(state)) throw new AppError(400, '登录请求已失效，请重新登录', 'UAC_FLOW');
  const name = flowCookie(state);
  const cookie = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith(name + '='));
  res.clearCookie(name, cookieOptions());
  const tx = readTransaction(cookie?.slice(name.length+1) || '');
  if (!['user', 'admin'].includes(tx.target) || tx.state !== state) throw new AppError(400, '登录请求无效', 'UAC_FLOW');
  const loginPage = webOrigin() + (tx.target === 'admin' ? '/console/login' : '/login');
  try {
    const result = await finishLogin(tx, params, req.ip || 'unknown');
    setLoginPrompt(res, tx.target === 'admin' ? 'ADMIN' : 'USER', false);
    setRefreshCookie(res, tx.target === 'admin' ? 'ADMIN' : 'USER', result.refreshToken, result.refreshExpiresAt);
    res.redirect(303, loginPage + '?uac=complete');
  } catch (error) {
    const code = error instanceof AppError ? error.code : 'UAC_FLOW';
    res.redirect(303, loginPage + '?uac=' + encodeURIComponent(code));
  }
}));

router.post('/mobile/start', authLimiter, requireAjax, asyncHandler(async (req,res) => {
  res.json(success(await startLogin('mobile', nativeSession(req) || needsLoginPrompt(req, 'USER'))));
}));
router.post('/mobile/complete', authLimiter, requireAjax, asyncHandler(async (req,res) => {
  const parsed = z.object({ proof: z.string().max(4096), code: z.string().min(1).max(4096),
    state: z.string().min(1).max(128), iss: z.string().url().max(512).optional() }).safeParse(req.body);
  if (!parsed.success) throw new AppError(400, '登录回调参数无效', 'UAC_FLOW');
  const { proof, ...params } = parsed.data;
  const tx = readTransaction(proof);
  if (tx.target !== 'mobile') throw new AppError(400, '登录请求无效', 'UAC_FLOW');
  const result = await finishLogin(tx, new URLSearchParams(params), req.ip || 'unknown');
  if (!('user' in result)) throw new AppError(403, '无效的前台登录', 'UAC_FLOW');
  if (!nativeSession(req)) setLoginPrompt(res, 'USER', false);
  sendUserSession(req, res, result);
}));
export default router;
