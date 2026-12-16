import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { AppError } from '../utils/AppError';

export const usernameRule = '用户名限 1–6 个字符，仅支持汉字、英文字母、数字和下划线。';

export function validUsername(value: string) {
  return /^(?:(?=\p{L})\p{Script=Han}|[A-Za-z0-9_]){1,6}(?![\s\S])/u.test(value);
}

function uacBindings(): Record<string, string> {
  return JSON.parse(process.env.UAC_ACCOUNT_BINDINGS || '{}');
}

export function uacIdentity(issuer: string, subject: string) {
  const key = createHash('sha256').update(JSON.stringify([issuer, subject])).digest('hex');
  const bindings = uacBindings();
  const automaticId = `uac:${key}`;
  const id = Object.hasOwn(bindings, key) ? bindings[key] : automaticId;
  return { id, automatic: id === automaticId };
}

export function isUacAccount(id: string) {
  return id.startsWith('uac:') || Object.values(uacBindings()).includes(id);
}

type UacUser = { id: string; email?: string; emailVerified?: boolean; enabled?: boolean; username?: string };

const unavailable = () => new AppError(503, '账号中心暂时无法修改用户名，请稍后重试。', 'UAC_USERNAME_UNAVAILABLE');
const bindingMismatch = () => new AppError(409, '账号绑定无法核对，请联系管理员。', 'UAC_BIND');

async function send(url: URL, init: RequestInit) {
  try {
    return await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(4000) });
  } catch {
    throw unavailable();
  }
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) throw unavailable();
  try { return await response.json(); } catch { throw unavailable(); }
}

export async function renameUacUsername(account: { id: string; email: string }, requested: string) {
  const issuer = process.env.UAC_ISSUER;
  if (!issuer) throw unavailable();
  const origin = new URL(issuer);
  const realmPath = '/realms/ticktock';
  const path = origin.pathname.replace(/\/$/, '');
  if (!path.endsWith(realmPath) || origin.username || origin.password || origin.search || origin.hash ||
      (origin.protocol !== 'https:' && !(process.env.NODE_ENV === 'test' && origin.hostname === '127.0.0.1' && origin.protocol === 'http:'))) {
    throw unavailable();
  }

  let secret: string | undefined;
  try {
    secret = process.env.UAC_PROFILE_SECRET_FILE
      ? readFileSync(process.env.UAC_PROFILE_SECRET_FILE, 'utf8').trim() : process.env.UAC_PROFILE_SECRET;
  } catch { throw unavailable(); }
  if (!secret) throw unavailable();

  const token = await readJson(await send(new URL(`${path}/protocol/openid-connect/token`, origin), {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: 'ticktock-profile-sync', client_secret: secret }),
  })) as { access_token?: unknown } | null;
  if (typeof token?.access_token !== 'string' || !token.access_token) throw unavailable();

  const headers = { Authorization: `Bearer ${token.access_token}` };
  const usersUrl = new URL(`${path.slice(0, -realmPath.length)}/admin/realms/ticktock/users`, origin);
  const search = new URL(usersUrl);
  search.search = new URLSearchParams({ email: account.email, exact: 'true', briefRepresentation: 'false' }).toString();
  const candidates = await readJson(await send(search, { headers }));
  if (!Array.isArray(candidates)) throw unavailable();
  // Email narrows the lookup. The issuer and immutable UAC user ID authorize the change.
  const matches = (candidates as UacUser[]).filter(user => user && typeof user.id === 'string' && user.id &&
    typeof user.email === 'string' && user.email.toLowerCase() === account.email.toLowerCase() &&
    user.enabled === true && user.emailVerified === true && uacIdentity(origin.origin + path, user.id).id === account.id);
  if (matches.length !== 1) throw bindingMismatch();

  const user = matches[0];
  const canonical = requested.toLowerCase();
  if (user.username === canonical) return canonical;
  const userUrl = new URL(`${usersUrl.pathname}/${encodeURIComponent(user.id)}`, origin);
  const updated = await send(userUrl, {
    method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ username: canonical }),
  });
  if (updated.status === 409) throw new AppError(409, '该用户名已被使用，请换一个。', 'USERNAME_TAKEN');
  if (updated.status !== 204) throw unavailable();

  const saved = await readJson(await send(userUrl, { headers })) as UacUser | null;
  if (saved?.id !== user.id || saved.username !== canonical) throw unavailable();
  return canonical;
}
