import { localizedServiceMessage, t as tr } from '@/shared/i18n';
import { trackWrite } from '@/state/workspace/live';
import { localProfileId, workspaceGeneration } from '@/features/local/context';
import axios, {
  isAxiosError,
  type AxiosError,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';

import { showToast } from '@/shared/components/ui/Toast';
import { Platform } from 'react-native';
import { fetch } from 'expo/fetch';
import { activeServer, restoreServer, serverUnavailable } from '@/shared/config/server';
import { getAuthUser, getTokens, setAccessToken } from '@/shared/lib/storage';

interface ApiErrorPayload {
  error?: {
    message?: string;
  };
}

interface ReadFeedback {
  silent?: boolean;
  handleNotFoundLocally?: boolean;
}

interface RetryableRequestConfig extends InternalAxiosRequestConfig, ReadFeedback {
  _retry?: boolean;
  _workspace?: number;
}

export interface ApiClient {
  get<T = unknown>(url: string, config?: AxiosRequestConfig & ReadFeedback): Promise<T>;
  post<T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T>;
  put<T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T>;
  patch<T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T>;
  delete<T = unknown>(url: string, config?: AxiosRequestConfig): Promise<T>;
}

const native = Platform.OS !== 'web';
// Pass URL + init to Expo directly. React Native's default XHR follows
// redirects and its shared cookie jar is not isolated by port.
const transport: AxiosRequestConfig = native ? {
  adapter: 'fetch',
  withCredentials: false,
  headers: { 'X-TickTock-Session': 'native' },
  env: {
    Request: null,
    Response: null,
    fetch: (url: string, options: RequestInit) =>
      fetch(url, { ...options, credentials: 'omit', redirect: 'error' }),
  } as unknown as AxiosRequestConfig['env'],
} : { withCredentials: true };
const axiosClient = axios.create({ ...transport, timeout: 15000 });

// The response interceptor unwraps AxiosResponse.data, so consumers receive T directly.
const remote = axiosClient as unknown as ApiClient;
function request<T>(
  method: 'get' | 'put' | 'post' | 'patch' | 'delete',
  url: string,
  data?: unknown,
  config?: AxiosRequestConfig,
): Promise<T> {
  const profile = localProfileId,
    generation = workspaceGeneration;
  if (profile)
    return import('@/features/local/repository')
      .then((m) => m.localRequest(profile, method.toUpperCase(), url, data))
      .then((r) => {
        if (generation !== workspaceGeneration) throw Error(tr("工作区已切换"));
        return r as T;
      });
  const scoped = Object.assign({}, config, { _workspace: generation });
  const pending =
    method === 'get' || method === 'delete'
      ? remote[method]<T>(url, scoped)
      : remote[method]<T>(url, data, scoped);
  if (method !== 'get') trackWrite(pending);
  return pending.then((r) => {
    if (generation !== workspaceGeneration) throw Error(tr("工作区已切换"));
    return r;
  });
}
export const apiClient: ApiClient = {
  get: (url, config) => request('get', url, undefined, config),
  delete: (url, config) => request('delete', url, undefined, config),
  post: (url, data, config) => request('post', url, data, config),
  put: (url, data, config) => request('put', url, data, config),
  patch: (url, data, config) => request('patch', url, data, config),
};

export function getErrorMessage(error: unknown): string | null {
  if (!isAxiosError(error)) return tr("请求失败，请稍后重试");

  if (!error.response) {
    if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
      return tr("请求超时，请检查网络后重试");
    }
    if (error.message === 'Network Error') {
      return tr("网络连接失败，请检查网络设置");
    }
    return tr("无法连接到服务器，请稍后重试");
  }

  const status = error.response.status;
  const responseData = error.response.data as ApiErrorPayload | undefined;
  const serverMessage = responseData?.error?.message;

  if (status === 401) return null;
  if (status === 403) return localizedServiceMessage(serverMessage, tr("没有权限执行此操作"));
  if (status === 404) return localizedServiceMessage(serverMessage, tr("请求的资源不存在"));
  if (status === 429) return tr("操作过于频繁，请稍后再试");
  if (status >= 500) return tr("服务器繁忙，请稍后重试");

  return serverMessage ? localizedServiceMessage(serverMessage, tr("请求失败，请稍后重试")) : null;
}

function assertCurrent(generation?: number) {
  if (generation !== workspaceGeneration || localProfileId || serverUnavailable())
    throw Error(tr("工作区已切换"));
}

axiosClient.interceptors.request.use(async (config) => {
  const generation = (config as RetryableRequestConfig)._workspace;
  if (!/^\/(?![\\/])/.test(config.url || '')) throw Error('Relative API path required');
  await restoreServer();
  assertCurrent(generation);
  const tokens = await getTokens();
  assertCurrent(generation);
  config.baseURL = activeServer().api;
  if (tokens?.accessToken) config.headers.Authorization = `Bearer ${tokens.accessToken}`;
  else config.headers.delete('Authorization');
  if (native && config.url === '/auth/logout') config.data = { refreshToken: tokens?.refreshToken };
  return config;
});

class InvalidSession extends Error {}
const refreshing = new Map<number, Promise<void>>();
async function rotate(request: RetryableRequestConfig, generation: number) {
  try {
    const [previous, owner] = await Promise.all([getTokens(), getAuthUser()]);
    assertCurrent(generation);
    if (!previous || (native && !previous.refreshToken)) throw new InvalidSession();
    // Another response may already have rotated this same session.
    if (request.headers.Authorization !== `Bearer ${previous.accessToken}`) return;
    const result = await axios.post(
      request.baseURL + '/auth/refresh',
      native ? { refreshToken: previous.refreshToken } : undefined,
      { ...transport, timeout: 15000, headers: { ...transport.headers, 'X-Requested-With': 'XMLHttpRequest' } },
    );
    assertCurrent(generation);
    const { accessToken, refreshToken, user } = result.data?.data ?? {};
    if (!result.data?.success || !user?.id) throw Error(tr("登录响应不完整"));
    if (!owner?.id || owner.id !== user.id) throw new InvalidSession();
    if (!accessToken || (native && !refreshToken)) throw Error('Invalid session');
    await setAccessToken(accessToken, native ? refreshToken : undefined);
  } catch (error) {
    if (generation !== workspaceGeneration || !(error instanceof InvalidSession ||
      (isAxiosError(error) && error.response?.status === 401))) throw error;
    // Resolve lazily to avoid the auth store's circular dependency on this client.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { useAuthStore }: typeof import('@/state/auth/useAuthStore') = require('@/state/auth/useAuthStore');
    if (generation === workspaceGeneration) await useAuthStore.getState().clearSession();
    throw error;
  } finally {
    refreshing.delete(generation);
  }
}

axiosClient.interceptors.response.use(
  (response) => response.data,
  async (error: AxiosError) => {
    const original = error.config as RetryableRequestConfig | undefined;
    if (original && original._workspace !== workspaceGeneration) throw error;
    const authLifecycle = ['/auth/login', '/auth/logout', '/auth/refresh', '/auth/register']
      .includes(original?.url || '');
    if (error.response?.status === 401 && original?.headers.Authorization && !original._retry && !authLifecycle) {
      original._retry = true;
      const generation = workspaceGeneration;
      const job = refreshing.get(generation) ?? rotate(original, generation);
      refreshing.set(generation, job);
      await job;
      assertCurrent(generation);
      return axiosClient(original);
    }

    const message = getErrorMessage(error);
    if (message && !original?.silent) {
      console.warn('[API Error]', message);
      if (error.response?.status !== 404 || !original?.handleNotFoundLocally) showToast(message, 'error');
    }
    throw error;
  },
);
