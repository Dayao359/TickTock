import { act, renderHook } from '@testing-library/react-native';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { controlFocusClock, useFocusClock, useFocusClockLifecycle } from './focusClock';
import { defaults, type Preferences } from './focusModes';
import { prepareAlarm, syncFocusAlarm } from './focusAlarm';
import { transitionTimer, type Timer, type TimerAction } from './timerState';

let mockTimer: Timer | null = null;
function mockChange(_id: string, action: TimerAction, duration: number, taskId: string | null, options?: Preferences) {
  mockTimer = transitionTimer(mockTimer, action, duration, taskId, Date.now(), options).timer;
  return Promise.resolve(mockTimer);
}
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual('crypto').randomUUID() }));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('./accountTimer', () => ({
  readAccountTimer: async () => mockTimer, changeAccountTimer: (...args: Parameters<typeof mockChange>) => mockChange(...args),
  uploadFocusRecords: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/features/local/timer', () => ({
  readTimer: async () => mockTimer, changeTimer: (...args: Parameters<typeof mockChange>) => mockChange(...args),
}));
jest.mock('./focusAlarm', () => ({
  prepareAlarm: jest.fn().mockResolvedValue(undefined), syncFocusAlarm: jest.fn().mockResolvedValue(undefined),
}));
beforeEach(() => {
  jest.useFakeTimers();
  mockTimer = null;
  useFocusClock.setState(useFocusClock.getInitialState(), true);
  useAuthStore.setState({ loading: false, privacyAccepted: true, isAuthenticated: true,
    localId: null, user: { id: 'A', name: 'A', email: 'a@example.test' } });
  jest.clearAllMocks();
});
afterEach(() => jest.useRealTimers());

it.each(['account', 'local'])('%s natural completion and manual stop preserve the expected idle display', async mode => {
  if (mode === 'local') useAuthStore.setState({ isAuthenticated: false, localId: 'local-user' });
  renderHook(() => useFocusClockLifecycle());
  await act(async () => {});
  expect(useFocusClock.getState().ready).toBe(true);
  await act(async () => { useFocusClock.setState({ options: { ...defaults, mode: 'countdown' } }); });
  await act(() => controlFocusClock('start', 60, null));
  await act(async () => { jest.advanceTimersByTime(60_001); });
  expect(useFocusClock.getState()).toMatchObject({ timer: null, completed: true });
  expect(syncFocusAlarm).toHaveBeenLastCalledWith(null, { dismiss: false });
  await act(() => controlFocusClock('start', 300, null));
  expect(useFocusClock.getState().timer?.duration).toBe(300);
  await act(() => controlFocusClock('stop', 300, null));
  expect(useFocusClock.getState()).toMatchObject({ timer: null, completed: false });
  expect(syncFocusAlarm).toHaveBeenLastCalledWith(null, { dismiss: true });
});

it('avoids alarm permission and deadlines for a running stopwatch', async () => {
  renderHook(() => useFocusClockLifecycle());
  await act(async () => {});
  await act(async () => { useFocusClock.setState({ options: { ...defaults, mode: 'stopwatch' } }); });
  await act(() => controlFocusClock('start', 0, null));
  await act(async () => { jest.advanceTimersByTime(3700000); });
  expect(prepareAlarm).not.toHaveBeenCalled();
  expect(syncFocusAlarm).toHaveBeenLastCalledWith(null, { dismiss: false });
  expect(useFocusClock.getState().timer).toMatchObject({ mode: 'stopwatch', status: 'running' });
});

it('waits for the user to start a rest and cancels the alarm on skip', async () => {
  renderHook(() => useFocusClockLifecycle());
  await act(async () => {});
  await act(() => controlFocusClock('start', 1500, null));
  await act(async () => { jest.advanceTimersByTime(1500001); });
  expect(useFocusClock.getState().timer).toMatchObject({ status: 'ready', cycle: { rest: true } });
  await act(() => controlFocusClock('start', 300, null));
  expect(syncFocusAlarm).toHaveBeenLastCalledWith(expect.objectContaining({ id: expect.stringMatching(/^break-/), title: '该休息时段已结束' }), { dismiss: false });
  await act(() => controlFocusClock('skip', 300, null));
  expect(useFocusClock.getState().timer).toMatchObject({ status: 'ready', cycle: { rest: false, round: 2 } });
  expect(syncFocusAlarm).toHaveBeenLastCalledWith(null, { dismiss: true });
});
