import { adminSession } from '../../../userSession';
import axios from 'axios';
import { endpoints } from '../../../endpoints';
import { useAuthStore } from '../store/authStore';
import { useToastStore } from '../components/Toast';

export const apiClient = axios.create({
  baseURL: endpoints.api,
  timeout: 15000,
  withCredentials: true,
});

function getErrorMessage(error: any): string | null {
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

  if (status === 401) return null;
  if (status === 403) return serverMsg || '没有权限执行此操作';
  if (status === 404) return serverMsg || '请求的资源不存在';
  if (status === 429) return '操作过于频繁，请稍后再试';
  if (status >= 500) return '服务器繁忙，请稍后重试';

  return serverMsg || null;
}

adminSession.attach(apiClient, () => {
  useAuthStore.getState().logout();
  window.location.href = '/console/login';
});

apiClient.interceptors.response.use(undefined, (error) => {
  const msg = getErrorMessage(error);
  if (msg) useToastStore.getState().addToast(msg, 'error');
  return Promise.reject(error);
});
