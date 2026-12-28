import { changeAccountTimer, hasLocalAccountFocus, readAccountTimer, uploadFocusRecords } from './accountTimer';
import { secondsLeft } from './timerState';
import { persistServer } from '@/shared/config/server';
import { focusApi } from './api/focusApi';

jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual('crypto').randomUUID() }));
const mockDisk = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockDisk.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockDisk.set(key, value); },
    removeItem: async (key: string) => { mockDisk.delete(key); },
  },
}));
jest.mock('./api/focusApi', () => ({ focusApi: { save: jest.fn() } }));
jest.mock('./taskFocus', () => ({ focusHistoryChanged: jest.fn() }));

const start = new Date('2026-01-01T12:00:00Z').getTime();
const save = jest.mocked(focusApi.save);
beforeEach(() => {
  jest.useFakeTimers().setSystemTime(start);
  mockDisk.clear();
  save.mockReset().mockResolvedValue({ success: true } as never);
});
afterEach(() => jest.useRealTimers());

test('protects the next occurrence while its timer is live, paused, or awaiting upload', async () => {
  await changeAccountTimer('A', 'start', 180, 'next');
  expect(await hasLocalAccountFocus('A', 'next')).toBe(true);
  expect(await hasLocalAccountFocus('A', 'another')).toBe(false);
  expect(await hasLocalAccountFocus('B', 'next')).toBe(false);
  await persistServer('https://other.example.test');
  expect(await hasLocalAccountFocus('A', 'next')).toBe(false);
  await persistServer(null);
  jest.setSystemTime(start + 95_000);
  await changeAccountTimer('A', 'pause', 180, null);
  expect(await hasLocalAccountFocus('A', 'next')).toBe(true);
  await changeAccountTimer('A', 'stop', 180, null);
  expect(await hasLocalAccountFocus('A', 'next')).toBe(true);
  await uploadFocusRecords('A', () => true);
  expect(await hasLocalAccountFocus('A', 'next')).toBe(false);
});

test('persisted deadlines survive sleep, account switches and concurrent completion with a retry', async () => {
  const timer = await changeAccountTimer('A', 'start', 180, 'cloud-task-1');
  jest.setSystemTime(start + 60_000);
  expect(secondsLeft((await readAccountTimer('A'))!)).toBe(120);
  expect(await readAccountTimer('B')).toBeNull();
  expect((await changeAccountTimer('A', 'pause', 180, null))?.left).toBe(120);
  jest.setSystemTime(start + 180_000);
  const resumed = await changeAccountTimer('A', 'start', 600, null);
  expect(resumed).toMatchObject({ id: timer!.id, taskId: 'cloud-task-1', end: start + 300_000 });
  jest.setSystemTime(start + 301_000);
  await Promise.all([
    changeAccountTimer('A', 'finish', 180, null),
    changeAccountTimer('A', 'finish', 180, null),
  ]);
  expect(await readAccountTimer('A')).toBeNull();
  await uploadFocusRecords('A', () => false);
  expect(save).not.toHaveBeenCalled();
  save.mockRejectedValueOnce(Error('response was lost'));
  await expect(uploadFocusRecords('A', () => true)).rejects.toThrow();
  await Promise.all([uploadFocusRecords('A', () => true), uploadFocusRecords('A', () => true)]);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1]).toEqual(save.mock.calls[0]);
  expect(save.mock.calls[0]).toEqual([timer!.id, {
    duration: 180, startedAt: new Date(start).toISOString(), taskId: 'cloud-task-1', completed: true, accountId: 'A',
  }]);
  await uploadFocusRecords('A', () => true);
  expect(save).toHaveBeenCalledTimes(2);
});

test('stopping a short timer discards it, while a partial minute-plus session preserves its start', async () => {
  await changeAccountTimer('A', 'start', 180, null);
  jest.setSystemTime(start + 59_000);
  await changeAccountTimer('A', 'stop', 180, null);
  await uploadFocusRecords('A', () => true);
  expect(save).not.toHaveBeenCalled();
  await changeAccountTimer('A', 'start', 180, null);
  jest.setSystemTime(start + 129_000);
  await changeAccountTimer('A', 'stop', 180, null);
  await uploadFocusRecords('A', () => true);
  expect(save.mock.calls[0][1]).toMatchObject({
    duration: 70, completed: false, startedAt: new Date(start + 59_000).toISOString(),
  });
});

test('identical account ids on different servers do not share timers or queued records', async () => {
  await changeAccountTimer('A', 'start', 180, 'first-task');
  jest.setSystemTime(start + 120_000);
  await changeAccountTimer('A', 'stop', 180, null);
  await changeAccountTimer('A', 'start', 180, 'second-task');
  await persistServer('https://other.example.test');
  expect(await readAccountTimer('A')).toBeNull();
  await uploadFocusRecords('A', () => true);
  expect(save).not.toHaveBeenCalled();
  await persistServer(null);
  expect(await readAccountTimer('A')).toMatchObject({ taskId: 'second-task' });
  await uploadFocusRecords('A', () => true);
  expect(save).toHaveBeenCalledTimes(1);
  expect(save.mock.calls[0][1]).toMatchObject({ taskId: 'first-task', accountId: 'A' });
});
