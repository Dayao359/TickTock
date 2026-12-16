import type { Request, Response } from 'express';
import type { AuthService } from '../services/authService';
import { getRefreshCookie, setRefreshCookie } from './refreshCookie';
import { success } from './response';

// A transport choice, never proof of identity. Native clients cannot isolate
// cookies by port, so their session must never be sourced from a web cookie.
export function nativeSession(req: Request) {
  return req.get('X-TickTock-Session') === 'native';
}

export function userRefreshToken(req: Request) {
  if (!nativeSession(req)) return getRefreshCookie(req, 'USER');
  const token = req.body?.refreshToken;
  return typeof token === 'string' && token.length <= 1024 ? token : undefined;
}

export function sendUserSession(
  req: Request, res: Response, session: Awaited<ReturnType<typeof AuthService.userLogin>>,
) {
  const { refreshToken, refreshExpiresAt, accessToken, user } = session;
  res.set('Cache-Control', 'no-store');
  if (nativeSession(req)) {
    res.json(success({ accessToken, user, refreshToken }));
    return;
  }
  setRefreshCookie(res, 'USER', refreshToken, refreshExpiresAt);
  res.json(success({ accessToken, user }));
}
