import { localizedServiceMessage, t as tr } from '@/shared/i18n';
import { create } from 'zustand';
import { Platform } from 'react-native';
import { selection, enterProfile, renameProfile, setMode } from '@/features/local/database';
import { selectWorkspace, localProfileId, workspaceGeneration } from '@/features/local/context';
import { parseServer, persistServer, restoreServer, serverUnavailable } from '@/shared/config/server';
import { probeServer } from '@/features/auth/serverProbe';
import { isAxiosError } from 'axios';
import type { User } from '@/shared/types';
import { authApi } from '@/features/auth/api/authApi';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import {
  getAccessToken,
  getAuthUser,
  getAutoLogin,
  getPrivacyConsent,
  savePrivacyConsent,
  setAccessToken,
  clearTokens,
  clearServerState,
  setAuthUser,
  getSavedCredentials as getStoredCredentials,
  setSavedCredentials as setStoredCredentials,
} from '@/shared/lib/storage';

interface AuthState {
  privacyAccepted: boolean;
  setPrivacyAccepted: (accepted: boolean) => Promise<void>;
  serverRevision: number;
  switchServer: (value: string | null) => Promise<void>;
  openAccount: (user: User, accessToken: string, refreshToken?: string) => Promise<void>;
  localId: string | null;
  syncPending: boolean;
  localError: string;
  enterLocal: (id?: string, autoLocal?: boolean) => Promise<void>;
  beginSync: () => Promise<void>;
  finishSync: () => Promise<void>;
  user: User | null;
  isAuthenticated: boolean;
  loading: boolean;

  login: (email: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  logout: () => Promise<void>;
  clearSession: () => Promise<void>;
  register: (
    email: string,
    name: string,
    password: string,
    verificationCode: string,
  ) => Promise<{ status: 'success' | 'pending' | 'error'; message?: string }>;
  sendRegisterCode: (email: string) => Promise<{ ok: boolean; message?: string }>;
  getSavedCredentials: () => Promise<{ email: string; password: string } | null>;
  setSavedCredentials: (email: string, password: string, remember: boolean) => Promise<void>;
  sessionPending: boolean;
  verifying: boolean;
  retrySession: () => Promise<void>;
  verifySession: () => Promise<void>;
  forgotPassword: (email: string) => Promise<{ ok: boolean; message?: string }>;
  resetPasswordByCode: (
    email: string,
    code: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; message?: string }>;
  updateProfile: (data: {
    name?: string;
    avatar?: string;
  }) => Promise<{ ok: boolean; message?: string }>;
}

function getApiErrorMessage(error: unknown, fallback: string): string {
  if (!isAxiosError(error)) return fallback;
  const data = error.response?.data as { error?: { message?: string } } | undefined;
  return localizedServiceMessage(data?.error?.message, fallback);
}

export const consentPrompt = '请先勾选并同意隐私政策。';

let switching = false;
function assertCurrent(epoch: number) {
  if (switching || epoch !== workspaceGeneration || serverUnavailable())
    throw Error(tr("工作区已切换"));
}

export const useAuthStore = create<AuthState>((set, get) => ({
  serverRevision: 0,
  switchServer: async (value) => {
    const signedOut = () => !get().isAuthenticated && !get().localId && !get().loading;
    if (switching || !signedOut() || Platform.OS === 'web') throw Error(tr("请先退出当前工作区。"));
    const epoch = workspaceGeneration;
    let server;
    try {
      server = parseServer(value);
    } catch {
      throw Error(tr("请输入 HTTPS 站点地址，可附带 /api/v1。"));
    }
    switching = true;
    try {
      await restoreServer();
      if (value !== null) {
        try {
          await probeServer(server);
        } catch {
          throw Error(tr("无法验证服务，请检查地址、证书和网络。"));
        }
      }
      if (epoch !== workspaceGeneration || !signedOut()) throw Error(tr("工作区已切换"));
      // Invalidate callbacks before clearing storage. Commit the new destination last.
      selectWorkspace(null);
      useWorkspaceStore.getState().clearAll();
      try {
        await clearServerState();
        if (get().syncPending) await setMode('login');
        await persistServer(value);
      } catch {
        throw Error(tr("保存服务器地址失败，请重试。"));
      }
      set(state => ({
        serverRevision: state.serverRevision + 1, sessionPending: false, verifying: false, syncPending: false,
        user: null, localId: null, isAuthenticated: false,
      }));
    } finally {
      switching = false;
    }
  },
  privacyAccepted: false,
  setPrivacyAccepted: async (accepted) => {
    await savePrivacyConsent(accepted);
    set({ privacyAccepted: accepted });
  },
  openAccount: async (user, accessToken, refreshToken) => {
    const epoch = workspaceGeneration;
    assertCurrent(epoch);
    if (!get().privacyAccepted) throw Error(tr(consentPrompt));
    const profile = await selection().catch((error: Error) => {
      set({ localError: error.message });
      return null;
    });
    assertCurrent(epoch);
    if (profile && (profile.mode === 'login' || profile.mode === 'local')) await setMode('cloud');
    assertCurrent(epoch);
    await setAccessToken(accessToken, refreshToken);
    assertCurrent(epoch);
    await setAuthUser(user);
    assertCurrent(epoch);
    selectWorkspace(null);
    useWorkspaceStore.getState().clearAll();
    set({ sessionPending: false, verifying: false, user, localId: null, isAuthenticated: true, syncPending: profile?.mode === 'pending', loading: false });
  },
  localId: null,
  syncPending: false,
  localError: '',
  enterLocal: async (id, autoLocal) => {
    if (switching) throw Error(tr("工作区已切换"));
    if (!get().privacyAccepted) throw Error(tr(consentPrompt));
    const profile = await enterProfile(id, autoLocal);
    selectWorkspace(profile.id);
    useWorkspaceStore.getState().clearAll();
    set({
      sessionPending: false, verifying: false,
      user: { ...profile, email: '' },
      localId: profile.id,
      syncPending: false,
      isAuthenticated: false,
      loading: false,
      localError: '',
    });
  },
  beginSync: async () => {
    await setMode('pending');
    selectWorkspace(null);
    useWorkspaceStore.getState().clearAll();
    set({ localId: null, user: null, isAuthenticated: false, syncPending: true, loading: true });
    await get().verifySession();
  },
  finishSync: async () => {
    await setMode('cloud');
    set({ syncPending: false });
  },
  user: null,
  isAuthenticated: false,
  loading: true,

  login: async (email: string, password: string) => {
    if (!get().privacyAccepted) return { ok: false, message: tr(consentPrompt) };
    try {
      const epoch = workspaceGeneration;
      const res = await authApi.login(email, password);
      assertCurrent(epoch);
      if (res.success) {
        await get().openAccount(res.data.user, res.data.accessToken, res.data.refreshToken);
        return { ok: true };
      }
      return { ok: false, message: tr("登录失败") };
    } catch (error) {
      return { ok: false, message: getApiErrorMessage(error, tr("登录失败，请稍后重试")) };
    }
  },

  logout: async () => {
    if (get().localId) {
      await setMode('login');
      selectWorkspace(null);
      useWorkspaceStore.getState().clearAll();
      set({ localId: null, user: null, isAuthenticated: false, syncPending: false });
      return;
    }
    await authApi.logout().catch(() => undefined);
    await get().clearSession();
  },

  clearSession: async () => {
    if (localProfileId) return;
    selectWorkspace(null);
    const generation = workspaceGeneration;
    await clearTokens();
    if (generation !== workspaceGeneration) return;
    set({ sessionPending: false, verifying: false, user: null, isAuthenticated: false, loading: false });
    useWorkspaceStore.getState().clearAll();
  },

  sendRegisterCode: async (email: string) => {
    try {
      const res = await authApi.sendRegisterCode(email);
      if (res.success) {
        return { ok: true, message: localizedServiceMessage(res.data.message, tr("验证码已发送，请查收邮箱")) };
      }
      return { ok: false, message: tr("发送失败") };
    } catch (error) {
      return { ok: false, message: getApiErrorMessage(error, tr("发送失败，请稍后重试")) };
    }
  },

  register: async (email: string, name: string, password: string, verificationCode: string) => {
    try {
      const epoch = workspaceGeneration;
      const res = await authApi.register(email, name, password, verificationCode);
      assertCurrent(epoch);
      if (res.success) {
        if (res.data.pending) {
          return { status: 'pending' as const, message: localizedServiceMessage(res.data.message, tr("注册审核中，请稍后登录")) };
        }
        if (!res.data.accessToken || !res.data.user) {
          return { status: 'error' as const, message: tr("注册响应不完整") };
        }
        if (get().privacyAccepted) await get().openAccount(res.data.user, res.data.accessToken, res.data.refreshToken);
        return { status: 'success' as const };
      }
      return { status: 'error' as const, message: tr("注册失败") };
    } catch (error) {
      return {
        status: 'error' as const,
        message: getApiErrorMessage(error, tr("注册失败，请稍后重试")),
      };
    }
  },

  getSavedCredentials: async () => {
    return getStoredCredentials();
  },

  setSavedCredentials: async (email: string, password: string, remember: boolean) => {
    await setStoredCredentials(email, password, remember);
  },

  forgotPassword: async (email: string) => {
    try {
      const res = await authApi.forgotPassword(email);
      if (res.success) {
        return { ok: true, message: localizedServiceMessage(res.data.message, tr("验证码已发送，请查收邮箱")) };
      }
      return { ok: false, message: tr("发送失败") };
    } catch (error) {
      return { ok: false, message: getApiErrorMessage(error, tr("发送失败，请稍后重试")) };
    }
  },

  resetPasswordByCode: async (email: string, code: string, newPassword: string) => {
    try {
      const res = await authApi.resetPasswordByCode(email, code, newPassword);
      if (res.success) {
        return { ok: true, message: localizedServiceMessage(res.data.message, tr("密码已重置，请登录")) };
      }
      return { ok: false, message: tr("重置失败") };
    } catch (error) {
      return { ok: false, message: getApiErrorMessage(error, tr("重置失败，请稍后重试")) };
    }
  },

  updateProfile: async (data: { name?: string; avatar?: string }) => {
    try {
      const profile = get().user;
      if (get().localId && profile?.id) {
        const updated = {
          id: profile.id,
          name: data.name ?? profile.name,
          avatar: data.avatar ?? profile.avatar!,
        };
        await renameProfile(updated);
        set({ user: { ...updated, email: '' } });
        return { ok: true };
      }
      const epoch = workspaceGeneration;
      const res = await authApi.updateProfile(data);
      assertCurrent(epoch);
      if (res.success) {
        const updatedUser = res.data.user;
        await setAuthUser(updatedUser);
        assertCurrent(epoch);
        set({ user: updatedUser });
        return { ok: true };
      }
      return { ok: false, message: tr("更新失败") };
    } catch (error) {
      return { ok: false, message: getApiErrorMessage(error, tr("更新失败，请稍后重试")) };
    }
  },

  verifySession: async () => {
    await restoreServer();
    const privacyAccepted = await getPrivacyConsent().catch(() => false);
    if (!privacyAccepted) {
      selectWorkspace(null);
      set({ privacyAccepted, user: null, localId: null, isAuthenticated: false, syncPending: false, loading: false });
      return;
    }
    set({ privacyAccepted });
    if (Platform.OS !== 'web') {
      try {
        const p = await selection();
        if (p?.mode === 'local' && p.autoLocal) {
          await get().enterLocal(p.id);
          return;
        }
        if (p?.mode === 'login' || p?.mode === 'local') {
          set({ user: null, isAuthenticated: false, loading: false, syncPending: false });
          return;
        }
        set({ syncPending: p?.mode === 'pending', localError: '' });
      } catch (e) {
        set({ localError: e instanceof Error ? e.message : tr("无法读取本地档案"), loading: false });
        return;
      }
    }
    await get().retrySession();
  },

  sessionPending: false,
  verifying: false,
  retrySession: async () => {
    const state = get();
    if (switching || !state.privacyAccepted || state.verifying || state.isAuthenticated || localProfileId ||
        (!state.loading && !state.sessionPending)) return;
    const generation = workspaceGeneration;
    const current = () => generation === workspaceGeneration && get().privacyAccepted && !localProfileId;
    set({ verifying: true });
    try {
      const [token, autoLogin] = await Promise.all([getAccessToken(), getAutoLogin()]);
      if (!current()) return;
      if (!token || autoLogin === 'false') {
        if (token) await clearTokens();
        if (current()) set({ sessionPending: false, user: null, isAuthenticated: false });
        return;
      }
      const owner = await getAuthUser();
      if (!current()) return;
      const res = await authApi.getMe(true);
      if (!current()) return;
      if (!res.success || !res.data?.user?.id) throw Error(tr("暂时无法连接 TickTock。"));
      if (owner?.id && owner.id !== res.data.user.id) return await get().clearSession();
      await setAuthUser(res.data.user);
      if (current()) set({ sessionPending: false, user: res.data.user, isAuthenticated: true });
    } catch (error) {
      if (!current()) return;
      if (isAxiosError(error) && error.response?.status === 401) return await get().clearSession();
      // No cached identity is trusted until the server confirms it.
      set({ sessionPending: true, user: null, isAuthenticated: false });
    } finally {
      if (generation === workspaceGeneration) set({ loading: false, verifying: false });
    }
  },
}));
