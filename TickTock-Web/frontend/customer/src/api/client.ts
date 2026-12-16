import { userSession } from '../../../userSession';
import { endpoints } from '../../../endpoints';
import axios from 'axios';
import { useToastStore } from '../contexts/ToastContext';

export const apiClient = axios.create({
  baseURL: endpoints.api,
  timeout: 15000,
  withCredentials: true,
});

declare module 'axios' {
  interface AxiosRequestConfig {
    silent?: boolean;
    workspaceId?: string;
  }
}

function getErrorMessage(error: any): string | null {
  // No response — network or timeout error
  if (!error.response) {
    if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
      return '请求超时，请检查网络后重试';
    }
    if (error.message === 'Network Error') {
      return '网络连接失败，请检查网络设置';
    }
    return '无法连接到服务器，请稍后重试';
  }

  const status = error.response.status;
  const serverMsg = error.response.data?.error?.message;

  // 401 is handled by the refresh interceptor
  if (status === 401) return null;
  if (status === 403) return serverMsg || '没有权限执行此操作';
  if (status === 404) return serverMsg || '请求的资源不存在';
  if (status === 429) return '操作过于频繁，请稍后再试';
  if (status >= 500) return '服务器繁忙，请稍后重试';

  // Other 4xx — use server message if available
  return serverMsg || null;
}

userSession.attach(apiClient, () => {
  window.location.href = '/login';
});

export function activeSession() {
  const session = userSession.current();
  if (session) return { id: session.profile.id, generation: session.generation, token: session.token };
}

let token = activeSession()?.token;
apiClient.interceptors.request.use(config => {
  if (config.workspaceId && activeSession()?.id !== config.workspaceId) throw new axios.CanceledError();
  return config;
});
apiClient.interceptors.response.use(response => {
  const next = activeSession()?.token;
  if (token !== next) {
    token = next;
    window.dispatchEvent(new Event('ticktock:access-changed'));
  }
  return response;
}, (error) => {
  if (error.config?.silent) throw error;
  // The settings pane reports its own optional metadata error in place.
  if (axios.isCancel(error) || error.config?.url === '/entitlements') return Promise.reject(error);
  const msg = getErrorMessage(error);
  if (msg) useToastStore.getState().showToast(msg, 'error');
  return Promise.reject(error);
});
