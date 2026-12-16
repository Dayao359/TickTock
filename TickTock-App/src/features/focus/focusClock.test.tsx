import { act, renderHook } from '@testing-library/react-native';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { controlFocusClock, useFocusClock, useFocusClockLifecycle } from './focusClock';
import { syncFocusAlarm } from './focusAlarm';
import { transitionTimer, type Timer, type TimerAction } from './timerState';

let mockTimer: Timer | null = null;
function mockChange(_id: string, action: TimerAction, duration: number, taskId: string | null) {
  mockTimer = transitionTimer(mockTimer, action, duration, taskId).timer;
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
  await act(() => controlFocusClock('start', 60, null));
  await act(async () => { jest.advanceTimersByTime(60_001); });
  expect(useFocusClock.getState()).toMatchObject({ timer: null, completed: mode === 'account' });
  expect(syncFocusAlarm).toHaveBeenLastCalledWith(null, { dismiss: false });
  await act(() => controlFocusClock('start', 300, null));
  expect(useFocusClock.getState().timer?.duration).toBe(300);
  await act(() => controlFocusClock('stop', 300, null));
  expect(useFocusClock.getState()).toMatchObject({ timer: null, completed: false });
  expect(syncFocusAlarm).toHaveBeenLastCalledWith(null, { dismiss: true });
});
