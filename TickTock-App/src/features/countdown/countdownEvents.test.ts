const mockNative = { syncCountdowns: jest.fn().mockResolvedValue(undefined) };
const mockApi = { list: jest.fn(), update: jest.fn(), create: jest.fn(), delete: jest.fn() };
const mockAuth = { privacyAccepted: true, localId: 'alice', syncPending: false, isAuthenticated: false };
jest.mock('expo', () => ({ requireOptionalNativeModule: () => mockNative }));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('./api/countdownApi', () => ({ countdownApi: mockApi }));
jest.mock('@/state/auth/useAuthStore', () => ({ useAuthStore: { getState: () => mockAuth } }));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/shared/i18n', () => ({ t: (value: string) => value, useLanguage: { getState: () => ({ language: 'en' }) } }));

const silent = { id: '1', title: 'Legacy', targetDate: '2026-12-12T00:00:00.000Z', color: '#abc' };
const timed = { id: '2', title: 'Timed', targetDate: '2027-01-02T00:00+08:00', color: '#def' };

test('update and delete reconcile the accepted changes even if an older fetch finishes afterwards', async () => {
  const { refreshCountdowns, saveCountdown, deleteCountdown } = require('./countdownEvents') as typeof import('./countdownEvents');
  mockApi.list.mockResolvedValueOnce({ data: [silent, timed] });
  await refreshCountdowns();
  const active = [{ id: timed.id, end: Date.UTC(2027, 0, 1, 16), title: timed.title }];
  expect(JSON.parse(mockNative.syncCountdowns.mock.lastCall![1])).toEqual(active);
  let finish!: () => void;
  mockApi.list.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ data: [timed] }); }));
  const stale = refreshCountdowns();
  const cleared = { ...timed, targetDate: '2027-01-02' };
  mockApi.update.mockResolvedValueOnce({ data: cleared });
  await saveCountdown(timed.id, cleared);
  finish();
  await stale;
  expect(mockNative.syncCountdowns).toHaveBeenLastCalledWith('alice', '[]', true);
  mockApi.update.mockResolvedValueOnce({ data: timed });
  await saveCountdown(timed.id, timed);
  expect(JSON.parse(mockNative.syncCountdowns.mock.lastCall![1])).toEqual(active);
  mockApi.delete.mockResolvedValueOnce({ data: { id: timed.id } });
  await deleteCountdown(timed.id);
  expect(mockNative.syncCountdowns).toHaveBeenLastCalledWith('alice', '[]', true);
});

test('a new workspace drops the previous owner even offline, without replacing its own restored alarms', async () => {
  const { refreshCountdowns, useCountdownEvents } = require('./countdownEvents') as typeof import('./countdownEvents');
  mockAuth.localId = 'bob';
  mockApi.list.mockRejectedValueOnce(Error('offline'));
  await expect(refreshCountdowns()).rejects.toThrow('offline');
  expect(useCountdownEvents.getState()).toEqual({ owner: 'bob', events: null });
  expect(mockNative.syncCountdowns).toHaveBeenLastCalledWith('bob', 'null', true);
  mockAuth.privacyAccepted = false;
  await refreshCountdowns();
  expect(mockNative.syncCountdowns).toHaveBeenLastCalledWith('', '[]', true);
});
