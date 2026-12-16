import { AppState, type AppStateStatus } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { io, type Socket } from 'socket.io-client';
import { authApi } from '@/features/auth/api/authApi';
import { getAccessToken } from '@/shared/lib/storage';
import { selectWorkspace } from '@/features/local/context';
import { refreshCountdowns } from '@/features/countdown/countdownEvents';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { onWorkspaceRefresh, requestWorkspaceRefresh, trackWrite } from '@/state/workspace/live';
import { useSocket } from './useSocket';

jest.mock('@/features/local/database', () => ({}));
jest.mock('@/features/auth/api/authApi', () => ({ authApi: { getMe: jest.fn() } }));
jest.mock('@/shared/lib/storage', () => ({ getAccessToken: jest.fn() }));
jest.mock('@/features/countdown/countdownEvents', () => ({ refreshCountdowns: jest.fn() }));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));

const user = { id: 'account', name: '用户', email: 'user@example.test' };
const reload = jest.fn();
const connect = jest.fn();
const disconnect = jest.fn();
const handlers: Record<string, (value?: unknown) => void> = {};
let lifecycle: (state: AppStateStatus) => void;
const tick = async (ms = 400) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  selectWorkspace(null);
  useAuthStore.setState({ user, isAuthenticated: true, localId: null, privacyAccepted: true, syncPending: false, loading: false });
  useWorkspaceStore.setState({ reloadData: reload.mockResolvedValue(undefined) });
  jest.mocked(authApi.getMe).mockResolvedValue({ success: true, data: { user } });
  jest.mocked(getAccessToken).mockResolvedValue('new-token');
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    lifecycle = listener;
    return { remove: jest.fn() };
  });
  jest.mocked(io).mockReturnValue({
    connect, disconnect, connected: false, active: false,
    on: (name: string, handler: (value?: unknown) => void) => { handlers[name] = handler; },
  } as unknown as Socket);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  selectWorkspace(null);
});

test('scoped events coalesce, wait for writes and schedule one trailing read after an in-flight pull', async () => {
  let finish!: () => void;
  let written!: () => void;
  trackWrite(new Promise<void>(resolve => { written = resolve; }));
  reload.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  renderHook(useSocket);
  for (let i = 0; i < 50; i++) handlers['workspace:changed']({ scope: 'tasks' });
  await tick();
  expect(reload).not.toHaveBeenCalled();
  written();
  await tick();
  expect(reload).toHaveBeenCalledWith({ silent: true, tasks: true, groups: false, notifications: false });
  handlers['workspace:changed']({ scope: 'groups' });
  handlers['workspace:changed']({ scope: 'notifications' });
  await tick(5000);
  expect(reload).toHaveBeenCalledTimes(1);
  finish();
  await tick(1000);
  expect(reload).toHaveBeenCalledTimes(2);
  expect(reload).toHaveBeenLastCalledWith({ silent: true, tasks: true, groups: true, notifications: true });
  expect(refreshCountdowns).not.toHaveBeenCalled();
  expect(authApi.getMe).not.toHaveBeenCalled();
});

test('reconnect, resume, payload-free events and restore refresh the active account including mounted screens', async () => {
  const habits = jest.fn();
  const stats = jest.fn();
  const remove = onWorkspaceRefresh(['habits'], habits);
  const removeStats = onWorkspaceRefresh(['focus-sessions', 'tasks'], stats);
  const { unmount } = renderHook(useSocket);
  handlers['workspace:changed']({ scope: 'habits' });
  await tick();
  expect(habits).toHaveBeenCalledTimes(1);
  expect(stats).not.toHaveBeenCalled();
  expect(reload).not.toHaveBeenCalled();
  lifecycle('background');
  handlers['workspace:changed']();
  await tick(6000);
  expect(reload).not.toHaveBeenCalled();
  lifecycle('active');
  handlers.connect();
  await tick();
  expect(reload).toHaveBeenCalledTimes(1);
  expect(habits).toHaveBeenCalledTimes(2);
  expect(stats).toHaveBeenCalledTimes(1);
  expect(refreshCountdowns).toHaveBeenCalledWith(true);
  expect(authApi.getMe).toHaveBeenCalledWith(true);
  handlers.connect();
  await tick(6000);
  requestWorkspaceRefresh();
  await tick(6000);
  expect(reload).toHaveBeenCalledTimes(3);
  handlers['workspace:changed']();
  unmount();
  await tick(6000);
  expect(reload).toHaveBeenCalledTimes(3);
  remove();
  removeStats();
});

test('server expiry verifies the HTTP session before retrying with the newest token', async () => {
  renderHook(useSocket);
  expect(connect).toHaveBeenCalledTimes(1);
  handlers.disconnect('io server disconnect');
  handlers.connect_error();
  await tick(2950);
  expect(connect).toHaveBeenCalledTimes(1);
  await tick(100);
  expect(authApi.getMe).toHaveBeenCalledTimes(1);
  expect(connect).toHaveBeenCalledTimes(2);
  const done = jest.fn();
  const auth = jest.mocked(io).mock.calls[0][1]?.auth;
  if (typeof auth !== 'function') throw Error('Expected token callback');
  auth(done);
  await tick();
  expect(done).toHaveBeenCalledWith({ token: 'new-token' });
  let release!: () => void;
  jest.mocked(getAccessToken).mockImplementationOnce(() => new Promise(resolve => {
    release = () => resolve('stale-token');
  }));
  auth(done);
  handlers['workspace:changed']();
  selectWorkspace('local');
  release();
  await tick(1000);
  expect(done).toHaveBeenCalledTimes(1);
  expect(reload).not.toHaveBeenCalled();
});

test('a delayed profile from another login cannot replace the active user', async () => {
  let finish!: () => void;
  jest.mocked(authApi.getMe).mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ success: true, data: { user: { ...user, name: '旧账号' } } });
  }));
  renderHook(useSocket);
  handlers['workspace:changed']({ scope: 'profile' });
  await tick();
  selectWorkspace(null);
  act(() => useAuthStore.setState({ user: { ...user, id: 'another' } }));
  finish();
  await tick();
  expect(useAuthStore.getState().user?.id).toBe('another');
});

test.each([{ localId: 'local' }, { isAuthenticated: false }, { syncPending: true }, { privacyAccepted: false }])(
  'no transport or token read when the account is unavailable %j', settings => {
    useAuthStore.setState(settings);
    renderHook(useSocket);
    expect(io).not.toHaveBeenCalled();
    expect(getAccessToken).not.toHaveBeenCalled();
  },
);
