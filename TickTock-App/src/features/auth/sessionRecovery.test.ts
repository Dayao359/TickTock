import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { act, renderHook } from '@testing-library/react-native';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import { selectWorkspace } from '@/features/local/context';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useNetworkStatus } from '@/shared/hooks/useNetworkStatus';
import { apiClient } from '@/shared/api/client';
import { getAccessToken, setAccessToken, setAuthUser, setAutoLogin } from '@/shared/lib/storage';

jest.mock('@/features/local/database', () => ({ selection: async () => null }));
jest.mock('@/state/workspace/useWorkspaceStore', () => ({
  useWorkspaceStore: { getState: () => ({ clearAll: jest.fn() }) },
}));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/state/workspace/live', () => ({ trackWrite: jest.fn() }));
jest.mock('axios', () => {
  const real = jest.requireActual('axios').default;
  const adapter = jest.fn();
  const create = real.create.bind(real);
  real.create = (config: object) => create({ ...config, adapter });
  const post = real.post.bind(real);
  real.post = (url: string, data: unknown, config: object) => post(url, data, { ...config, adapter });
  real.defaults.adapter = adapter;
  return { __esModule: true, ...jest.requireActual('axios'), default: real };
});

const adapter = axios.defaults.adapter as jest.Mock;
const account = { id: 'a', name: 'A', email: 'a@example.invalid' };
const auth = useAuthStore.getState;
const fail = (config: InternalAxiosRequestConfig, status?: number) => {
  const e = new AxiosError('unavailable', 'ECONNABORTED', config);
  if (status) e.response = { config, status, statusText: '', headers: {}, data: {} };
  throw e;
};
const ok = (id = 'a') => ({ data: { success: true, data: { accessToken: 'renewed', refreshToken: 'next', user: { ...account, id } } } });
const rotate = (c: InternalAxiosRequestConfig) => c.url?.endsWith('/auth/refresh');

beforeEach(async () => {
  selectWorkspace(null);
  adapter.mockReset();
  const disk = new Map<string, string>();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async key => disk.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { disk.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async key => { disk.delete(key); });
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  await auth().setPrivacyAccepted(true);
  await setAuthUser(account);
  await setAccessToken('original', 'refresh');
});

it('respects an explicit opt-out on cold start without using the cookie', async () => {
  await setAutoLogin(false);
  await auth().verifySession();
  expect(adapter).not.toHaveBeenCalled();
  expect(await getAccessToken()).toBeNull();
  expect(auth().isAuthenticated).toBe(false);
});

it('keeps the session locked during an outage, retries twice, then resumes on reconnect', async () => {
  jest.useFakeTimers();
  try {
    adapter.mockImplementation(async c => fail(c, 503));
    await auth().verifySession();
    expect(auth()).toMatchObject({ sessionPending: true, isAuthenticated: false, user: null });
    expect(await getAccessToken()).toBe('original');
    const view = renderHook(useNetworkStatus);
    const notify = jest.mocked(NetInfo.addEventListener).mock.calls.at(-1)![0];
    await act(async () => { await jest.advanceTimersByTimeAsync(90000); });
    expect(adapter).toHaveBeenCalledTimes(3);
    adapter.mockResolvedValue(ok());
    await act(async () => {
      notify({ isConnected: false } as NetInfoState);
      notify({ isConnected: true } as NetInfoState);
    });
    expect(auth()).toMatchObject({ isAuthenticated: true, sessionPending: false, user: account });
    view.unmount();
  } finally { jest.useRealTimers(); }
});

it.each([undefined, 429, 503])('retains a running session on refresh failure %s and recovers on next read', async status => {
  useAuthStore.setState({ user: account, isAuthenticated: true, loading: false });
  adapter.mockImplementation(async c => fail(c, rotate(c) ? status : 401));
  await expect(apiClient.get('/tasks')).rejects.toThrow();
  expect(await getAccessToken()).toBe('original');
  expect(auth().isAuthenticated).toBe(true);
  adapter.mockImplementation(async c => rotate(c) || c.headers.Authorization === 'Bearer renewed' ? ok() : fail(c, 401));
  await apiClient.get('/tasks');
  expect(await getAccessToken()).toBe('renewed');
});

it('shares refresh, checks the owner and only replays each request once', async () => {
  adapter.mockImplementation(async c => rotate(c) || c.headers.Authorization === 'Bearer renewed' ? ok() : fail(c, 401));
  await Promise.all([apiClient.get('/tasks'), apiClient.get('/groups')]);
  const rotations = adapter.mock.calls.filter(([c]) => rotate(c));
  expect(rotations).toHaveLength(1);
  expect(rotations[0][0].withCredentials).toBe(false);
  expect(rotations[0][0].headers['X-TickTock-Session']).toBe('native');
  expect(adapter).toHaveBeenCalledTimes(5);
});

it.each(['revoked', 'wrong-owner', 'retry-denied'])('stops on %s', async condition => {
  adapter.mockImplementation(async c => rotate(c) && condition !== 'revoked'
    ? ok(condition === 'wrong-owner' ? 'b' : 'a') : fail(c, 401));
  await auth().verifySession();
  expect(auth()).toMatchObject({ sessionPending: false, isAuthenticated: false, loading: false });
  expect(await getAccessToken()).toBeNull();
  expect(adapter.mock.calls.filter(([c]) => rotate(c))).toHaveLength(1);
});

it('ignores a late refresh from another workspace', async () => {
  adapter.mockImplementation(async c => {
    if (!rotate(c)) return fail(c, 401);
    selectWorkspace(null);
    await setAccessToken('different');
    return ok();
  });
  await expect(apiClient.get('/tasks')).rejects.toThrow();
  expect(await getAccessToken()).toBe('different');
});
