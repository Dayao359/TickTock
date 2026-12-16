import { CookieOptions, Request, Response } from 'express';
import { RefreshSubject } from '@prisma/client';

const COOKIE_NAMES: Record<RefreshSubject, string> = {
  ADMIN: 'ticktock_admin_refresh',
  USER: 'ticktock_user_refresh',
};

const COOKIE_PATHS: Record<RefreshSubject, string> = {
  ADMIN: '/api/v1/admin/auth',
  USER: '/api/v1/auth',
};

const cookieOptions = (subjectType: RefreshSubject): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV !== 'development',
  sameSite: 'strict',
  path: COOKIE_PATHS[subjectType],
});

function parseCookies(header?: string) {
  const cookies = new Map<string, string>();
  if (!header) return cookies;

  for (const entry of header.split(';')) {
    const separator = entry.indexOf('=');
    if (separator < 0) continue;
    const name = entry.slice(0, separator).trim();
    const value = entry.slice(separator + 1).trim();
    if (!name) continue;
    try {
      cookies.set(name, decodeURIComponent(value));
    } catch {
      // Ignore malformed cookie values.
    }
  }

  return cookies;
}

const promptCookie = (subject: RefreshSubject) => 'ticktock_reauth_' + subject.toLowerCase();
const promptOptions = { httpOnly: true, secure: true, sameSite: 'lax' as const, path: '/api/v1/auth/uac' };

export function needsLoginPrompt(req: Request, subject: RefreshSubject) {
  return parseCookies(req.headers.cookie).get(promptCookie(subject)) === '1';
}

export function setLoginPrompt(res: Response, subject: RefreshSubject, needed: boolean) {
  if (needed) res.cookie(promptCookie(subject), '1', { ...promptOptions, maxAge: 30 * 86400000 });
  else res.clearCookie(promptCookie(subject), promptOptions);
}

export function getRefreshCookie(req: Request, subjectType: RefreshSubject) {
  return parseCookies(req.headers.cookie).get(COOKIE_NAMES[subjectType]);
}

export function setRefreshCookie(res: Response, subjectType: RefreshSubject, token: string, expiresAt: Date) {
  res.cookie(COOKIE_NAMES[subjectType], token, {
    ...cookieOptions(subjectType),
    expires: expiresAt,
  });
}

export function clearRefreshCookie(res: Response, subjectType: RefreshSubject) {
  res.clearCookie(COOKIE_NAMES[subjectType], cookieOptions(subjectType));
}
