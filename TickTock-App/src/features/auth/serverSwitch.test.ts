import { fetch } from 'expo/fetch';
import * as SecureStore from 'expo-secure-store';
import { apiClient } from '@/shared/api/client';
import { API_BASE_URL, SOCKET_URL } from '@/shared/config';
import { activeServer, parseServer, restoreServer, serverKey } from '@/shared/config/server';
import {
  getTokens, getAuthUser, getSavedCredentials, setAccessToken, setAuthUser,
  setSavedCredentials, setResumePoint, setAutoLogin, UAC_PENDING,
} from '@/shared/lib/storage';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { selectWorkspace } from '@/features/local/context';
import { setMode } from '@/features/local/database';
import { completeUacLogin, getLoginProvider } from './uac';

jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/features/local/database', () => ({
  selection: jest.fn().mockResolvedValue(null), setMode: jest.fn().mockResolvedValue(undefined),
}));

const disk = new Map<string, string>();
const calls = jest.mocked(fetch);
const health = { success: true, data: { status: 'ok' } };
const site = 'https://self.example.test:8443';
const account = { id: 'same', email: 'test@example.test', name: 'Test' };
const auth = () => useAuthStore.getState();

function response(body: unknown, status = 200) {
  return {
    ok: status === 200, status, headers: { get: () => 'application/json' },
    json: async () => body, text: async () => JSON.stringify(body),
  } as never;
}

beforeEach(async () => {
  jest.clearAllMocks();
  disk.clear();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async key => disk.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { disk.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async key => { disk.delete(key); });
  selectWorkspace(null);
  useAuthStore.setState({ ...useAuthStore.getInitialState(), privacyAccepted: true, loading: false }, true);
  await restoreServer();
  if (activeServer().custom) await auth().switchServer(null);
  calls.mockReset().mockResolvedValue(response(health));
});

it.each(['', 'ftp://api.test', 'http://api.test', 'https://foo@api.test', 'https://foo:pass@api.test',
  'https://api.test/path', 'https://api.test?url=test', 'https://api.test/#', 'https://api.test\\host',
  'https://api.test:65536', 'https://api.test:0', 'https://0177.0.0.1', 'https://api.test/../api/v1'])(
  'rejects invalid address %s before network access', async address => {
    await expect(auth().switchServer(address)).rejects.toThrow();
    expect(calls).not.toHaveBeenCalled();
    expect(activeServer().api).toBe(API_BASE_URL);
  },
);

it('normalizes the API and socket and allows emulator loopback', () => {
  expect(parseServer(' https://X.test ')).toMatchObject({ api: 'https://x.test/api/v1' });
  expect(parseServer('http://10.0.2.2:11100/api/v1/').socket).toBe('http://10.0.2.2:11100');
  expect(parseServer(site + '/api/v1/')).toEqual(parseServer(site));
});

it('probes anonymously and rejects a failed health response without changing state', async () => {
  await setAccessToken('old', 'refresh');
  calls.mockResolvedValueOnce(response({ success: true, data: { status: 'error' } }));
  await expect(auth().switchServer(site)).rejects.toThrow();
  expect(calls).toHaveBeenCalledWith(site + '/api/v1/health', expect.objectContaining({
    credentials: 'omit', redirect: 'error',
  }));
  expect(JSON.stringify(calls.mock.calls)).not.toMatch(/Authorization|old|refresh/);
  expect(await getTokens()).toEqual({ accessToken: 'old', refreshToken: 'refresh' });
  expect(activeServer().api).toBe(API_BASE_URL);
});

it('isolates the session, remembered credentials, login callback, cache and pending upload on switch', async () => {
  await setAccessToken('old', 'refresh');
  await setAuthUser(account);
  await setSavedCredentials(account.email, 'old-password', true);
  await setAutoLogin(true);
  await setResumePoint('previous-workspace');
  const pending = JSON.stringify({ server: serverKey(), state: 'state', proof: 'proof' });
  disk.set(UAC_PENDING, pending);
  disk.set('ticktock_local_recovery_file', 'local.db');
  disk.set('ticktock_privacy_accepted', 'true');
  useWorkspaceStore.setState({ hydrated: true });
  useAuthStore.setState({ syncPending: true });
  await auth().switchServer(site);
  expect(activeServer()).toMatchObject({ custom: true, api: site + '/api/v1', socket: site, issuer: '' });
  expect(disk.get('ticktock_server_v1')).toBe(site + '/api/v1');
  expect(disk.get('ticktock_local_recovery_file')).toBe('local.db');
  expect(disk.get('ticktock_privacy_accepted')).toBe('true');
  expect(disk.has(UAC_PENDING)).toBe(false);
  expect(disk.has('ticktock_auto_login')).toBe(false);
  expect(disk.has('ticktock_resume_workspace')).toBe(false);
  expect(await getTokens()).toBeNull();
  expect(await getAuthUser()).toBeNull();
  expect(await getSavedCredentials()).toBeNull();
  expect(useWorkspaceStore.getState().hydrated).toBe(false);
  expect(setMode).toHaveBeenCalledWith('login');
  expect(auth().syncPending).toBe(false);
  disk.set(UAC_PENDING, pending);
  await expect(completeUacLogin({ state: 'state', code: 'code' })).rejects.toThrow();
  expect(calls).toHaveBeenCalledTimes(1);
  await apiClient.get('/tasks');
  expect(calls.mock.calls[1][0]).toBe(site + '/api/v1/tasks');
  expect(calls.mock.calls[1][1]).toMatchObject({ credentials: 'omit', redirect: 'error' });
  expect(JSON.stringify(calls.mock.calls[1])).not.toMatch(/Authorization|old-password|refresh/);
  await auth().switchServer(null);
  expect(activeServer()).toMatchObject({ custom: false, api: API_BASE_URL, socket: SOCKET_URL });
  expect(disk.has('ticktock_server_v1')).toBe(false);
  expect(calls).toHaveBeenCalledTimes(2);
});

it('rotates only a native token pair and retries with the newly issued token', async () => {
  await auth().switchServer(site);
  await setAuthUser(account);
  await setAccessToken('old', 'old-refresh');
  calls.mockResolvedValueOnce(response({}, 401)).mockResolvedValueOnce(response({
    success: true, data: { user: account, accessToken: 'new', refreshToken: 'new-refresh' },
  }));
  await apiClient.get('/tasks');
  const [first, refresh, retry] = calls.mock.calls.slice(1);
  expect(first[1]?.headers).toMatchObject({ Authorization: 'Bearer old' });
  expect(refresh[0]).toBe(site + '/api/v1/auth/refresh');
  expect(refresh[1]).toMatchObject({
    credentials: 'omit', redirect: 'error', body: JSON.stringify({ refreshToken: 'old-refresh' }),
    headers: { 'X-TickTock-Session': 'native' },
  });
  expect(retry[1]?.headers).toMatchObject({ Authorization: 'Bearer new' });
  expect(await getTokens()).toEqual({ accessToken: 'new', refreshToken: 'new-refresh' });
});

it('drops a delayed refresh after switching servers, without retrying against the new destination', async () => {
  await setAccessToken('old', 'refresh');
  let respond!: () => void;
  const started = new Promise<void>(ready => {
    calls.mockResolvedValueOnce(response({}, 401)).mockImplementationOnce(() => new Promise(resolve => {
      respond = () => resolve(response({ data: { accessToken: 'stale', refreshToken: 'stale-refresh' } }));
      ready();
    }));
  });
  const request = apiClient.get('/tasks');
  await started;
  await auth().switchServer(site);
  await setAccessToken('new', 'new-refresh');
  respond();
  await expect(request).rejects.toThrow('工作区已切换');
  expect(calls).toHaveBeenCalledTimes(3);
  expect(await getTokens()).toEqual({ accessToken: 'new', refreshToken: 'new-refresh' });
});

it('rejects a remote issuer on a custom server and never forwards credentials to absolute URLs', async () => {
  await auth().switchServer(site);
  await setAccessToken('secret');
  calls.mockResolvedValueOnce(response({ data: { mode: 'uac', accountUrl: 'https://elsewhere.test' } }));
  await expect(getLoginProvider()).rejects.toThrow();
  await expect(apiClient.get('https://elsewhere.test')).rejects.toThrow();
  await expect(apiClient.get('//elsewhere.test')).rejects.toThrow();
  expect(JSON.stringify(calls.mock.calls)).not.toMatch(/secret|elsewhere/);
});

it('only allows signed-out switches and never changes server if persistence fails', async () => {
  useAuthStore.setState({ isAuthenticated: true });
  await expect(auth().switchServer(site)).rejects.toThrow();
  useAuthStore.setState({ isAuthenticated: false, localId: 'profile' });
  await expect(auth().switchServer(site)).rejects.toThrow();
  useAuthStore.setState({ localId: null });
  expect(calls).not.toHaveBeenCalled();
  jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(Error('write failed'));
  await expect(auth().switchServer(site)).rejects.toThrow();
  expect(activeServer().api).toBe(API_BASE_URL);
});
