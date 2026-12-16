import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import type { User } from '@ticktock/shared-types/customer';
import type { Admin } from '@ticktock/shared-types/admin';
import { endpoints, sessionKey } from './endpoints';

const preference = sessionKey('ticktock_auto_login');
export const autoLogin = () => (localStorage.getItem(preference) ?? localStorage.getItem('ticktock_auto_login')) !== 'off';
export const setAutoLogin = (on: boolean) => localStorage.setItem(preference, on ? 'on' : 'off');
export const hostedMobile = sessionKey('ticktock_hosted_mobile');

type Session<P> = { generation: string; token: string; profile: P };
type BoundRequest = InternalAxiosRequestConfig & { generation?: string; retried?: boolean };
const changed = () => Error('登录会话已变化，请重新打开工作区');

function createSession<P extends { id: string }>(role: 'user' | 'admin') {
  const admin = role === 'admin';
  const key = sessionKey(role);
  // Old credentials have no record of their server. Do not adopt them on upgrade.
  for (const legacy of [role + '_access_token', role + '_refresh_token', admin ? 'admin_info' : 'ticktock_auth']) {
    localStorage.removeItem(legacy);
    sessionStorage.removeItem(legacy);
  }

  function read(): Session<P> | null {
    try {
      const session = JSON.parse(sessionStorage.getItem(key) ?? localStorage.getItem(key) ?? 'null');
      return session?.generation && session.token && session.profile?.id ? session : null;
    } catch {
      return null;
    }
  }

  // Bind this tab to the login it loaded. Another tab must not change its request identity.
  let generation = read()?.generation;
  function current() {
    const state = read();
    return state?.generation === generation ? state : null;
  }

  function login(token: string, profile: P) {
    if (!profile?.id || !token) throw changed();
    const persistent = admin || (autoLogin() && !sessionStorage.getItem(hostedMobile));
    const next = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    const value = JSON.stringify({ token, profile, generation: next });
    (persistent ? localStorage : sessionStorage).setItem(key, value);
    (persistent ? sessionStorage : localStorage).removeItem(key);
    generation = next;
  }

  function clear() {
    if (current()) {
      if (sessionStorage.getItem(key)) sessionStorage.removeItem(key);
      else localStorage.removeItem(key);
    }
    generation = undefined;
  }

  function update(expected: string, token: string, profile: P) {
    const state = current();
    if (!state || state.generation !== expected || !token || profile?.id !== state.profile.id) throw changed();
    const storage = sessionStorage.getItem(key) ? sessionStorage : localStorage;
    storage.setItem(key, JSON.stringify({ generation: expected, token, profile }));
  }

  function attach(client: AxiosInstance, onExpired: () => void) {
    const auth = admin ? '/admin/auth/' : '/auth/';
    const pending = new Map<string, Promise<void>>();
    async function refresh(expected: string) {
      const response = await axios.post(endpoints.api + auth + 'refresh', undefined, {
        withCredentials: true,
        timeout: 15000,
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      const result = response.data.data;
      // In particular, an HttpOnly cookie may have changed in a second tab.
      update(expected, result.accessToken, result[role]);
    }

    client.interceptors.request.use((config: BoundRequest) => {
      if (config.baseURL !== endpoints.api || !/^\/(?![\/\\])/.test(config.url ?? '')) {
        throw Error('请求地址必须属于当前服务');
      }
      const state = current();
      if ((generation && !state) || (config.generation && config.generation !== state?.generation)) throw changed();
      if (state) {
        config.generation = state.generation;
        config.headers.Authorization = 'Bearer ' + state.token;
      }
      return config;
    });
    client.interceptors.response.use(
      response => {
        const expected = (response.config as BoundRequest).generation;
        if (expected && current()?.generation !== expected) throw changed();
        return response.data;
      },
      async error => {
        const request: BoundRequest = error.config;
        const expected = request?.generation;
        if (error.response?.status !== 401 || !expected || request.retried ||
            ['login', 'refresh', 'logout'].some(path => request.url === auth + path)) throw error;
        if (current()?.generation !== expected) throw changed();
        if (!pending.has(expected)) {
          pending.set(expected, refresh(expected).catch(reason => {
            if (current()?.generation === expected) {
              clear();
              onExpired();
            }
            throw reason;
          }).finally(() => pending.delete(expected)));
        }
        await pending.get(expected);
        request.retried = true;
        return client(request);
      },
    );
  }

  return { current, login, clear, update, attach };
}

export const userSession = createSession<User & { id: string }>('user');
export const adminSession = createSession<Admin>('admin');
