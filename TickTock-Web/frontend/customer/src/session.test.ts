import axios, { type InternalAxiosRequestConfig } from 'axios';
import { afterEach, expect, it, vi } from 'vitest';

const profile = { id: 'same-id', name: 'Sample', email: 'sample@example.org' };
const admin = {
  ...profile, role: 'NORMAL' as const, status: 'ACTIVE' as const,
  createdAt: '2026-01-01T00:00:00Z', lastLoginAt: null,
};

async function site(host: string, socket = '') {
  vi.resetModules();
  vi.stubEnv('VITE_API_BASE_URL', 'https://' + host + '/api/v1');
  vi.stubEnv('VITE_SOCKET_URL', socket);
  const endpoints = await import('../../endpoints');
  const sessions = await import('../../userSession');
  const client = axios.create({ baseURL: endpoints.endpoints.api });
  const expired = vi.fn();
  sessions.userSession.attach(client, expired);
  return { ...endpoints, ...sessions, client, expired };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  localStorage.clear();
  sessionStorage.clear();
});

it('keeps both roles, account caches and realtime credentials bound to their deployment', async () => {
  localStorage.setItem('admin_access_token', 'legacy');
  sessionStorage.setItem('user_access_token', 'legacy');
  const first = await site('one.example.org');
  expect(first.userSession.current()).toBeNull();
  expect(first.adminSession.current()).toBeNull();
  first.userSession.login('user-one', profile);
  first.adminSession.login('admin-one', admin);

  const other = await site('two.example.org');
  expect(other.accountKey(profile.id)).not.toBe(first.accountKey(profile.id));
  expect(other.accountKey(profile.id)).not.toBe(other.accountKey('another'));
  expect(other.userSession.current()).toBeNull();
  expect(other.adminSession.current()).toBeNull();
  const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => ({
    status: 200, statusText: 'OK', data: {}, headers: {}, config,
  }));
  await other.client.get('/tasks', { adapter });
  expect(adapter.mock.calls[0][0].headers.Authorization).toBeUndefined();
  const otherSocket = await site('one.example.org', 'wss://events.example.org');
  expect(otherSocket.userSession.current()).toBeNull();
  expect(otherSocket.adminSession.current()).toBeNull();

  const restored = await site('one.example.org');
  expect(restored.userSession.current()?.token).toBe('user-one');
  expect(restored.adminSession.current()?.token).toBe('admin-one');
  await restored.client.get('/tasks', { adapter });
  expect(adapter.mock.calls[1][0].headers.Authorization).toBe('Bearer user-one');
  await expect(restored.client.get('https://another.example.org/api/v1/tasks', { adapter })).rejects.toThrow();
  await expect(restored.client.get('//another.example.org/api/v1/tasks', { adapter })).rejects.toThrow();
  await expect(restored.client.get('/tasks', { adapter, baseURL: other.endpoints.api })).rejects.toThrow();
  expect(adapter).toHaveBeenCalledTimes(2);
});

it('does not persist temporary logins to localStorage', async () => {
  const one = await site('one.example.org');
  one.setAutoLogin(false);
  one.userSession.login('temporary', profile);
  expect(localStorage.getItem(one.sessionKey('user'))).toBeNull();
  expect(one.userSession.current()?.token).toBe('temporary');
  sessionStorage.clear();
  expect((await site('one.example.org')).userSession.current()).toBeNull();
});

it('blocks requests from a stale tab when a new login replaces its session', async () => {
  const tab = await site('one.example.org');
  tab.userSession.login('first', profile);
  const newer = await site('one.example.org');
  newer.userSession.login('second', { ...profile, id: 'another' });
  const adapter = vi.fn();
  await expect(tab.client.post('/tasks', { title: 'old' }, { adapter })).rejects.toThrow(/会话/);
  expect(adapter).not.toHaveBeenCalled();
  tab.userSession.clear();
  expect(newer.userSession.current()?.token).toBe('second');
});

function unauthorized(config: InternalAxiosRequestConfig) {
  return Promise.reject({ response: { status: 401 }, config });
}

it('rejects a different account on refresh without replaying the original request', async () => {
  const siteA = await site('one.example.org');
  siteA.userSession.login('expired', profile);
  const adapter = vi.fn(unauthorized);
  vi.spyOn(axios, 'post').mockResolvedValue({ data: { data: { accessToken: 'new', user: { id: 'another' } } } });
  await expect(siteA.client.get('/local-sync/backup', { adapter })).rejects.toThrow(/会话/);
  expect(adapter).toHaveBeenCalledOnce();
  expect(siteA.expired).toHaveBeenCalledOnce();
  expect(siteA.userSession.current()).toBeNull();
});

it('does not restore an old token or replay a write when its refresh finishes after re-login', async () => {
  const one = await site('one.example.org');
  one.userSession.login('expired', profile);
  const adapter = vi.fn(unauthorized);
  const refresh = vi.spyOn(axios, 'post').mockImplementation(async () => {
    one.userSession.clear();
    one.userSession.login('new-session', profile);
    return { data: { data: { accessToken: 'old-session', user: profile } } };
  });
  await expect(one.client.post('/tasks', { title: 'old' }, { adapter })).rejects.toThrow(/会话/);
  expect(refresh).toHaveBeenCalledOnce();
  expect(adapter).toHaveBeenCalledOnce();
  expect(one.expired).not.toHaveBeenCalled();
  expect(one.userSession.current()?.token).toBe('new-session');
});

it('refreshes concurrent requests once, restores the response shape and preserves the server binding', async () => {
  const one = await site('one.example.org');
  one.userSession.login('expired', profile);
  const adapter = vi.fn(async (config: InternalAxiosRequestConfig) => config.headers.Authorization === 'Bearer renewed'
    ? { status: 200, statusText: 'OK', data: { success: true, data: ['mine'] }, headers: {}, config }
    : unauthorized(config));
  const refresh = vi.spyOn(axios, 'post').mockResolvedValue({ data: { data: { accessToken: 'renewed', user: profile } } });
  const jobs = [one.client.get('/tasks', { adapter }), one.client.get('/groups', { adapter })];
  for (const result of await Promise.all(jobs)) expect(result).toEqual({ success: true, data: ['mine'] });
  expect(refresh).toHaveBeenCalledOnce();
  expect(refresh.mock.calls[0][0]).toBe('https://one.example.org/api/v1/auth/refresh');
  expect(adapter).toHaveBeenCalledTimes(4);
});
