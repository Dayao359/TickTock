import { localizedServiceMessage, t as tr } from '@/shared/i18n';
import { Linking, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { isAxiosError } from 'axios';
import { apiClient } from '@/shared/api/client';
import type { ApiResponse, LoginData } from '@/shared/api/types';
import { fetch } from 'expo/fetch';
import { activeServer, restoreServer, serverKey, serverUnavailable } from '@/shared/config/server';
import { workspaceGeneration } from '@/features/local/context';
import { setSavedCredentials, UAC_PENDING as pendingKey } from '@/shared/lib/storage';
import { consentPrompt, useAuthStore } from '@/state/auth/useAuthStore';

const ajax = { headers: { 'X-Requested-With': 'XMLHttpRequest' } };
type Provider = { mode: 'local' | 'uac'; accountUrl?: string };
export async function getLoginProvider(): Promise<Provider> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    return await readProvider(controller.signal);
  } finally { clearTimeout(timeout); }
}

async function readProvider(signal: AbortSignal): Promise<Provider> {
  const epoch = workspaceGeneration;
  await restoreServer();
  if (serverUnavailable()) throw Error(tr("请重新设置服务器地址。"));
  const server = activeServer();
  const response = await fetch(server.api + '/auth/uac/provider', { signal, credentials: 'omit', redirect: 'error' });
  if (epoch !== workspaceGeneration) throw Error(tr("工作区已切换"));
  if (response.status === 404) return { mode: 'local' };
  if (!response.ok) throw Error(tr("暂时无法连接 TickTock。"));
  const { data } = await response.json();
  if (epoch !== workspaceGeneration) throw Error(tr("工作区已切换"));
  if (data?.mode === 'uac' && server.custom)
    throw Error(tr("自定义服务器请使用内置账号，统一登录需要配置默认服务器。"));
  if (!['local', 'uac'].includes(data?.mode)) throw Error(tr("无法读取登录配置。"));
  return data;
}

type Start = { state: string; proof: string; authorizationUrl: string };
export async function openUacLogin() {
  if (Platform.OS === 'web') {
    await Linking.openURL(new URL('/login', activeServer().api).href);
    return;
  }
  const { data } = await apiClient.post<ApiResponse<Start>>('/auth/uac/mobile/start', {}, ajax);
  if (!data.authorizationUrl.startsWith('https://')) throw Error(tr("登录地址无效。"));
  await SecureStore.setItemAsync(pendingKey, JSON.stringify({ server: serverKey(), state: data.state, proof: data.proof }));
  await setSavedCredentials('', '', false);
  await Linking.openURL(data.authorizationUrl);
}

export type Callback = { state?: string; code?: string; iss?: string; error?: string };
async function exchange(params: Callback) {
  const pending = JSON.parse((await SecureStore.getItemAsync(pendingKey)) || 'null');
  if (!pending || pending.server !== serverKey() || !params.state || pending.state !== params.state) throw Error(tr("登录请求已失效，请重新登录。"));
  if (params.error || !params.code) throw Error(tr("本次登录已取消。"));
  await establishUacSession(pending.proof, params.state, params.code, params.iss);
  await SecureStore.deleteItemAsync(pendingKey);
}

export async function establishUacSession(proof: string, state: string, code: string, iss?: string) {
  if (!useAuthStore.getState().privacyAccepted) throw Error(tr(consentPrompt));
  const { data } = await apiClient.post<ApiResponse<LoginData>>('/auth/uac/mobile/complete', {
    proof, state, code, iss,
  }, ajax);
  await useAuthStore.getState().openAccount(data.user, data.accessToken, data.refreshToken);
}

let inFlight: { state?: string; result: Promise<void> } | undefined;
export function completeUacLogin(params: Callback) {
  if (inFlight && inFlight.state === params.state) return inFlight.result;
  const result = exchange(params).finally(() => { if (inFlight?.result === result) inFlight = undefined; });
  inFlight = { state: params.state, result };
  return result;
}

export function loginError(error: unknown) {
  if (isAxiosError(error)) return localizedServiceMessage(error.response?.data?.error?.message, tr("无法连接登录服务。"));
  return error instanceof Error ? error.message : tr("请重新登录。");
}
