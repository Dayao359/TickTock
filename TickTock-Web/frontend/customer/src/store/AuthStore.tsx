import { userSession, hostedMobile } from '../../../userSession';
import { create } from 'zustand';
import type { User as CustomerUser } from '@ticktock/shared-types/customer';
import { apiClient } from '../api/client';

import { sessionKey } from '../../../endpoints';

type User = CustomerUser & { id: string };
const REMEMBER_EMAIL_KEY = sessionKey('ticktock_remembered_email');
const LEGACY_REMEMBER_KEY = 'ticktock_remember_credentials';

const readRememberedEmail = () => {
  try {
    const current = localStorage.getItem(REMEMBER_EMAIL_KEY);
    const parsed = JSON.parse(current || 'null');
    const email = typeof parsed?.email === 'string' ? parsed.email.trim() : '';

    localStorage.removeItem(LEGACY_REMEMBER_KEY);
    if (!email) {
      localStorage.removeItem(REMEMBER_EMAIL_KEY);
      return null;
    }

    localStorage.setItem(REMEMBER_EMAIL_KEY, JSON.stringify({ email }));
    return email;
  } catch {
    localStorage.removeItem(LEGACY_REMEMBER_KEY);
    localStorage.removeItem(REMEMBER_EMAIL_KEY);
    return null;
  }
};

readRememberedEmail();

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  logout: () => Promise<void>;
  register: (
    email: string,
    name: string,
    password: string,
    verificationCode: string,
  ) => Promise<{ status: 'success' | 'pending' | 'error'; message?: string }>;
  sendRegisterCode: (email: string) => Promise<{ ok: boolean; message?: string }>;
  getRememberedEmail: () => string | null;
  setRememberedEmail: (email: string, remember: boolean) => void;
  verifySession: () => Promise<void>;
  forgotPassword: (email: string) => Promise<{ ok: boolean; message?: string }>;
  resetPasswordByCode: (email: string, code: string, newPassword: string) => Promise<{ ok: boolean; message?: string }>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: userSession.current()?.profile ?? null,
  isAuthenticated: !!userSession.current(),
  loading: true,

  login: async (email: string, password: string) => {
    try {
      const res: any = await apiClient.post('/auth/login', { account: email, password });
      if (res.success) {
        sessionStorage.removeItem(hostedMobile);
        localStorage.setItem('ticktock_mobile_mode','cloud');
        userSession.login(res.data.accessToken, res.data.user);
        set({ user: res.data.user, isAuthenticated: true });
        return { ok: true };
      }
      return { ok: false, message: '登录失败' };
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || '登录失败，请稍后重试';
      return { ok: false, message: msg };
    }
  },

  logout: async () => {
    try {
      await apiClient.post('/auth/logout', undefined, {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // 服务端退出失败时仍清理本地认证状态。
    } finally {
      userSession.clear();
      set({ user: null, isAuthenticated: false });
    }
  },

  sendRegisterCode: async (email: string) => {
    try {
      const res: any = await apiClient.post('/auth/send-register-code', { email });
      if (res.success) {
        return { ok: true, message: res.data.message };
      }
      return { ok: false, message: '发送失败' };
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || '发送失败，请稍后重试';
      return { ok: false, message: msg };
    }
  },

  register: async (email: string, name: string, password: string, verificationCode: string) => {
    try {
      const res: any = await apiClient.post('/auth/register', { email, name, password, verificationCode });
      if (res.success) {
        if (res.data.pending) {
          return { status: 'pending' as const, message: res.data.message };
        }
        return { status: 'success' as const };
      }
      return { status: 'error' as const, message: '注册失败' };
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || '注册失败，请稍后重试';
      return { status: 'error' as const, message: msg };
    }
  },

  getRememberedEmail: () => readRememberedEmail(),

  setRememberedEmail: (email: string, remember: boolean) => {
    localStorage.removeItem(LEGACY_REMEMBER_KEY);
    if (remember) {
      localStorage.setItem(REMEMBER_EMAIL_KEY, JSON.stringify({ email: email.trim() }));
    } else {
      localStorage.removeItem(REMEMBER_EMAIL_KEY);
    }
  },

  forgotPassword: async (email: string) => {
    try {
      const res: any = await apiClient.post('/auth/forgot-password', { email });
      if (res.success) {
        return { ok: true, message: res.data.message };
      }
      return { ok: false, message: '发送失败' };
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || '发送失败，请稍后重试';
      return { ok: false, message: msg };
    }
  },

  resetPasswordByCode: async (email: string, code: string, newPassword: string) => {
    try {
      const res: any = await apiClient.post('/auth/verify-reset-code', { email, code, newPassword });
      if (res.success) {
        return { ok: true, message: res.data.message };
      }
      return { ok: false, message: '重置失败' };
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || '重置失败，请稍后重试';
      return { ok: false, message: msg };
    }
  },

  verifySession: async () => {
    const session = userSession.current();
    if (session) {
      try {
        const res: any = await apiClient.get('/auth/me');
        if (res.success) {
          const current = userSession.current();
          if (current?.generation !== session.generation) return;
          userSession.update(session.generation, current.token, res.data.user);
          set({ user: res.data.user, isAuthenticated: true, loading: false });
          return;
        }
      } catch (err) {
        if (userSession.current()?.generation !== session.generation) return;
        if((err as {response?:{status:number}}).response?.status!==401){
          set({loading:false});return;
        }
      }
      userSession.clear();
    }
    set({ user: null, isAuthenticated: false, loading: false });
  },
}));

export function useAuth() {
  return useAuthStore();
}
