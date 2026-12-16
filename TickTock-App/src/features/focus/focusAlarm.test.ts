const mockAlarm = {
  access: jest.fn(),
  sync: jest.fn(),
  syncCountdowns: jest.fn(),
  openSettings: jest.fn(),
  takeFullScreenNotice: jest.fn(),
};
jest.mock('expo', () => ({ requireOptionalNativeModule: () => mockAlarm }));
jest.mock('react-native', () => ({
  Platform: { OS: 'android', Version: 34 },
}));
jest.mock('@/shared/components/ui/AppDialog', () => ({ showDialog: jest.fn() }));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/shared/i18n', () => ({ t: (s: string) => s, useLanguage: { getState: () => ({ language: 'en' }) } }));

it('prioritizes exact alarm access, then offers optional full screen once per installation', async () => {
  const { showDialog } = require('@/shared/components/ui/AppDialog') as typeof import('@/shared/components/ui/AppDialog');
  const { prepareAlarm } = require('./focusAlarm') as typeof import('./focusAlarm');
  const access = { notifications: true, channel: true, exact: false, fullScreen: false };
  mockAlarm.access.mockResolvedValue(access);
  mockAlarm.openSettings.mockResolvedValue(undefined);
  const alerts = jest.mocked(showDialog);
  await prepareAlarm('focus');
  await prepareAlarm('countdown');
  expect(alerts).toHaveBeenCalledTimes(1);
  expect(alerts.mock.calls[0][0]).toBe('专注闹钟');
  alerts.mock.calls[0][2]?.[1].onPress?.();
  expect(mockAlarm.openSettings).toHaveBeenCalledWith('exact');
  expect(mockAlarm.takeFullScreenNotice).not.toHaveBeenCalled();

  mockAlarm.access.mockResolvedValue({ ...access, exact: true });
  mockAlarm.takeFullScreenNotice.mockResolvedValueOnce(true);
  await prepareAlarm('countdown');
  await prepareAlarm('countdown');
  expect(alerts).toHaveBeenCalledTimes(2);
  expect(alerts.mock.calls[1][0]).toBe('倒计时闹钟');
  alerts.mock.calls[1][2]?.[1].onPress?.();
  expect(mockAlarm.openSettings).toHaveBeenCalledWith('fullScreen');

  // Native storage remembers the optional prompt even after the JS process restarts.
  jest.resetModules();
  mockAlarm.takeFullScreenNotice.mockResolvedValueOnce(false);
  await (require('./focusAlarm') as typeof import('./focusAlarm')).prepareAlarm('focus');
  expect(require('@/shared/components/ui/AppDialog').showDialog).not.toHaveBeenCalled();
});

it('distinguishes natural expiry from user cancellation when reconciling a timer', async () => {
  const { syncFocusAlarm } = require('./focusAlarm') as typeof import('./focusAlarm');
  await syncFocusAlarm({ id: 'focus-1', end: 1000 });
  await syncFocusAlarm(null);
  await syncFocusAlarm(null, { dismiss: true });
  expect(mockAlarm.sync.mock.calls).toEqual([
    ['focus-1', 1000, true, false], [null, 0, true, false], [null, 0, true, true],
  ]);
});

it('schedules the task name with the native alarm on supported runtimes', async () => {
  const syncFocus = jest.fn().mockResolvedValue(undefined);
  Object.assign(mockAlarm, { syncFocus });
  try {
    const { syncFocusAlarm } = require('./focusAlarm') as typeof import('./focusAlarm');
    await syncFocusAlarm({ id: 'timer-2', end: 3000, title: 'Read agenda' });
    expect(syncFocus).toHaveBeenCalledWith('timer-2', 3000, true, false, 'Read agenda');
  } finally {
    Reflect.deleteProperty(mockAlarm, 'syncFocus');
  }
});
