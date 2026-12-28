import { hasLocalAccountFocus } from '@/features/focus/accountTimer';
import { apiClient } from '@/shared/api/client';
import { dayInfo, WORK_CALENDARS } from '@/shared/lib/workCalendar';
import { selectWorkspace } from '@/features/local/context';
import { tasksApi } from './tasksApi';
import { assertScheduleSupported, assertSchedulesSupported, loadCachedWorkCalendar, refreshWorkCalendar } from './workCalendar';

jest.mock('@/shared/config/server', () => ({ activeServer: () => ({ api: 'https://sync.example.test/api/v1' }) }));

const mockCache = {
  text: JSON.stringify({ api: 'https://sync.example.test/api/v1', calendars: {
    2098: { version: 10, holidays: [[101, 103, '元旦']], makeup: [] },
    2099: { version: 1, holidays: [[230, 231, '无效']], makeup: [] },
  } }),
};
jest.mock('expo-file-system', () => ({
  Paths: { document: 'documents' },
  File: class {
    exists = true;
    async text() { return mockCache.text; }
    write(value: string) { mockCache.text = value; }
  },
}));
jest.mock('@/shared/api/client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), put: jest.fn() },
}));
const api = jest.mocked(apiClient);
jest.mock('@/state/auth/useAuthStore', () => ({ useAuthStore: { getState: () => ({ user: { id: 'A' } }) } }));
jest.mock('@/features/focus/accountTimer', () => ({ hasLocalAccountFocus: jest.fn() }));
beforeEach(async () => {
  selectWorkspace(null);
  api.get.mockResolvedValueOnce({});
  await refreshWorkCalendar();
  jest.clearAllMocks();
});

test('cached workdays remain available offline, but do not prove server support', async () => {
  await loadCachedWorkCalendar();
  expect(dayInfo('2098-01-01')).toMatchObject({ holiday: '元旦', estimated: false });
  expect(dayInfo('2099-02-28').estimated).toBe(true);
  api.get.mockRejectedValueOnce(Error('offline'));
  await expect(assertScheduleSupported({ legalWorkday: true })).rejects.toThrow('请联网后重试');
  expect(dayInfo('2098-01-01').holiday).toBe('元旦');
});

test('unsupported accounts reject only adjusted schedules before the write', async () => {
  api.get.mockRejectedValueOnce({ isAxiosError: true, response: { status: 404 } });
  await expect(tasksApi.create({ title: '日报', repeat: 'WEEKDAY', legalWorkday: true }))
    .rejects.toThrow('暂不支持');
  api.get.mockResolvedValueOnce({ calendars: { 2099: { version: 1, holidays: [], makeup: [] } } });
  await expect(tasksApi.update('id', { restPolicy: 'next' })).rejects.toThrow('暂不支持');
  expect(api.post).not.toHaveBeenCalled();
  expect(api.put).not.toHaveBeenCalled();
  await tasksApi.create({ title: '年审', repeat: 'YEARLY', date: '2026-05-10', repeatMonth: 5 });
  await tasksApi.update('id', { title: '改名' });
  expect(api.get).toHaveBeenCalledTimes(2);
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.put).toHaveBeenCalledTimes(1);
});

test('cached data never replaces a newer year with an older version or a malformed update', async () => {
  api.get.mockResolvedValueOnce({ calendars: {
    2098: { version: 1, holidays: [[301, 301, '旧版本']], makeup: [] },
    2099: { version: 1, holidays: [[230, 231, '无效']], makeup: [] },
    2026: WORK_CALENDARS[2026],
  } });
  await Promise.all([refreshWorkCalendar(), assertScheduleSupported({ restPolicy: 'previous' })]);
  expect(api.get).toHaveBeenCalledTimes(1);
  const { api: source, calendars: persisted } = JSON.parse(mockCache.text);
  expect(source).toBe('https://sync.example.test/api/v1');
  expect(persisted[2098].version).toBe(10);
  expect(persisted[2099]).toBeUndefined();
  await tasksApi.update('id', { repeat: 'WEEKLY', restPolicy: 'previous' });
  expect(api.put).toHaveBeenCalledWith('/tasks/id', { repeat: 'WEEKLY', restPolicy: 'previous' });
  expect(api.get).toHaveBeenCalledTimes(1);
});

test('local schedules do not depend on the server, and a workspace switch cancels a pending cloud save', async () => {
  selectWorkspace('local');
  await assertScheduleSupported({ legalWorkday: true });
  expect(api.get).not.toHaveBeenCalled();
  selectWorkspace(null);
  api.get.mockResolvedValueOnce({ calendars: WORK_CALENDARS });
  const save = tasksApi.update('id', { restPolicy: 'skip' });
  selectWorkspace('different');
  await expect(save).rejects.toThrow('工作区已切换');
  expect(api.put).not.toHaveBeenCalled();
});

test('completion repeats require explicit server support even after a work calendar was installed', async () => {
  const schedule = { title: '保养', repeat: 'COMPLETION' as const, repeatInterval: 3, repeatUnit: 'month' as const };
  api.get.mockResolvedValue({ calendars: WORK_CALENDARS });
  await assertScheduleSupported({ legalWorkday: true });
  await expect(tasksApi.create(schedule)).rejects.toThrow('不支持完成后重复');
  await expect(assertSchedulesSupported([
    { kind: 'tasks', value: { restPolicy: 'next' } }, { kind: 'tasks', value: schedule },
  ])).rejects.toThrow('不支持完成后重复');
  expect(api.post).not.toHaveBeenCalled();
  api.get.mockResolvedValueOnce({ calendars: WORK_CALENDARS, completionRepeat: true });
  await assertScheduleSupported({ repeat: 'completion' });
  await tasksApi.create(schedule);
  expect(api.post).toHaveBeenCalledWith('/tasks', schedule);
});

test('local profiles do not query a server or inherit the previous account calendar', async () => {
  api.get.mockResolvedValueOnce({ calendars: WORK_CALENDARS, completionRepeat: true });
  await refreshWorkCalendar();
  selectWorkspace('offline-only');
  api.get.mockClear();
  await refreshWorkCalendar();
  expect(api.get).not.toHaveBeenCalled();
  expect(dayInfo('2098-01-01').estimated).toBe(true);
  selectWorkspace(null);
  api.get.mockResolvedValueOnce({});
  await expect(assertScheduleSupported({ repeat: 'completion' })).rejects.toThrow('不支持完成后重复');
});

test('cloud undo keeps a locally focused next task, including when its state cannot be verified', async () => {
  const undoRepeat = { id: 'next', createdAt: '2026-12-27T00:00:00.000Z' };
  const change = { completed: false, undoRepeat };
  const focus = jest.mocked(hasLocalAccountFocus);
  focus.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('unreadable')).mockResolvedValueOnce(false);
  await tasksApi.update('live', change);
  await tasksApi.update('unknown', change);
  await tasksApi.update('safe', change);
  selectWorkspace('preview');
  await tasksApi.update('local', change);
  expect(focus).toHaveBeenCalledTimes(3);
  expect(focus).toHaveBeenCalledWith('A', 'next');
  expect(api.put.mock.calls).toEqual([
    ['/tasks/live', { completed: false, keepNextOccurrence: true }],
    ['/tasks/unknown', { completed: false, keepNextOccurrence: true }],
    ['/tasks/safe', change],
    ['/tasks/local', change],
  ]);
});

test('older servers cannot silently remove a manually retained completion repeat', async () => {
  const change = { completed: false, completedAt: null, keepNextOccurrence: true };
  api.get.mockResolvedValueOnce({ calendars: WORK_CALENDARS, completionRepeat: true });
  await expect(tasksApi.update('a', change)).rejects.toThrow('保留下一期');
  expect(api.put).not.toHaveBeenCalled();
  await tasksApi.update('fixed', { completed: false, keepNextOccurrence: true });
  selectWorkspace('preview');
  await tasksApi.update('local', change);
  expect(api.get).toHaveBeenCalledTimes(1);
  selectWorkspace(null);
  api.get.mockResolvedValueOnce({ repeatUndoPolicy: true });
  await tasksApi.update('b', change);
  await tasksApi.update('c', change);
  expect(api.get).toHaveBeenCalledTimes(2);
  expect(api.put.mock.calls.map(([path]) => path)).toEqual(['/tasks/fixed', '/tasks/local', '/tasks/b', '/tasks/c']);
});
