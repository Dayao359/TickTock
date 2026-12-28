import { act, renderHook, waitFor } from '@testing-library/react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { nextWeek, planDateLabel, plannedAgenda, readOrder, reorderPlan } from './dailyPlan';
import { todayProgress } from './taskOperations';
import { useDailyPlan } from './useDailyPlan';

const mockStorage = new Map<string, string>();
jest.mock('expo-sqlite/kv-store', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStorage.get(key) ?? null,
    setItemSync: (key: string, value: string) => mockStorage.set(key, value),
  },
}));
jest.mock('@/shared/lib/taskUtils', () => ({
  ...jest.requireActual('@/shared/lib/taskUtils'), getTodayStr: () => '2026-12-28',
}));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));

const today = '2026-12-28';
const report = normalizeTask({ id: 'report', title: '写周报', date: '2027-01-01', repeat: 'weekly', reminder: '2027-01-01T16:00:00+08:00' });
const notes = normalizeTask({ id: 'book', title: '读书笔记' });
const due = normalizeTask({ id: 'today', title: '今天', date: today });
const late = normalizeTask({ id: 'late', title: '逾期', date: '2026-12-25' });
const order = ['book', 'report', 'today'];
const tasks = [report, notes, due, late];

test('Chinese dates do not depend on the Android system language', () => {
  const native = jest.spyOn(Date.prototype, 'toLocaleDateString').mockReturnValue('Mon');
  try {
    expect(planDateLabel(today, 'zh-CN', 'date')).toBe('2026年12月28日');
    expect(planDateLabel(today, 'zh-CN', 'weekday')).toBe('周一');
    expect(planDateLabel('2027-01-01', 'zh-CN', 'full')).toBe('2027年1月1日 周五');
    expect(planDateLabel('2027-01-04', 'zh-CN', 'short')).toBe('1月4日');
    expect(native).not.toHaveBeenCalled();
  } finally {
    native.mockRestore();
  }
});

test('planning partitions pending cards without changing deadlines, repeat, reminders or progress', () => {
  const before = JSON.stringify(tasks);
  const agenda = plannedAgenda(tasks, today, new Set(), order);
  expect(agenda.plan).toEqual([notes, report, due]);
  expect(agenda.overdue).toEqual([late]);
  expect(agenda.today).toEqual([]);
  expect(agenda.future).toEqual([]);
  expect(todayProgress(tasks, today)).toMatchObject({ late: 1, remaining: 1, total: 2, done: 0 });
  expect(JSON.stringify(tasks)).toBe(before);
  const removed = plannedAgenda(tasks, today, new Set(), ['book']);
  expect(removed.future).toEqual([report]);
  expect(removed.today).toEqual([due]);
});

test('early / undated completions enter today’s history once, undo keeps the hidden slot', () => {
  const finished = tasks.map(t => t === due || t === late ? t :
    { ...t, completed: true, completedAt: new Date(2026, 11, 28, 15).toISOString() });
  const leaving = plannedAgenda(finished, today, new Set(['report']), order);
  expect(leaving.done).toHaveLength(1);
  expect(leaving.plan.map(t => t.id)).toEqual(['report', 'today']);
  const settled = plannedAgenda(finished, today, new Set(), order);
  expect(settled.done).toHaveLength(2);
  expect(settled.plan).toEqual([due]);
  expect(todayProgress(finished, today)).toMatchObject({ total: 2, done: 0, early: 1 });
  const moved = reorderPlan(order, ['book', 'today'], 1, 0);
  expect(plannedAgenda(tasks, today, new Set(), moved).plan).toEqual([due, report, notes]);
  expect(reorderPlan(order, order, 0, -1)).toBe(order);
});

test('week starts tomorrow across the year boundary and responds to date changes', () => {
  const week = nextWeek([...tasks, { ...report, deleted: true }, { ...report, completed: true }], today);
  expect(week.map(d => d.date)).toEqual(['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']);
  expect(week.map(d => d.rows.length)).toEqual([0, 0, 0, 1, 0, 0, 0]);
  const moved = nextWeek([{ ...report, date: week[0].date }, due], today);
  expect(moved.map(d => d.rows.length)).toEqual([1, 0, 0, 0, 0, 0, 0]);
});

test('weekly completion holds only the exiting card, supports undo and releases its slot', () => {
  const finished = { ...report, completed: true };
  const leaving = new Set([report.id]);
  const other = { ...finished, id: 'older' };
  expect(nextWeek([finished, other], today, leaving)[3].rows).toEqual([finished]);
  expect(nextWeek([finished, other], today)[3].rows).toEqual([]);
  expect(nextWeek([report, other], today, leaving)[3].rows).toEqual([report]);
  expect(nextWeek([{ ...finished, deleted: true }], today, leaving)[3].rows).toEqual([]);
});

test('order persists separately per owner and expires when the local day changes', async () => {
  const { result, rerender } = renderHook(({ owner, day }: { owner: string; day: string }) => useDailyPlan(owner, day), {
    initialProps: { owner: 'local.1', day: today },
  });
  await waitFor(() => expect(result.current?.ids).toEqual([]));
  const oldSave = result.current!.save;
  act(() => { expect(oldSave(order)).toBe(true); });
  expect(result.current?.ids).toEqual(order);
  rerender({ owner: 'account.1', day: today });
  await waitFor(() => expect(result.current?.ids).toEqual([]));
  expect(oldSave(['foreign'])).toBe(false);
  rerender({ owner: 'local.1', day: today });
  await waitFor(() => expect(result.current?.ids).toEqual(order));
  rerender({ owner: 'local.1', day: '2026-12-29' });
  await waitFor(() => expect(result.current?.ids).toEqual([]));
  expect(readOrder(JSON.stringify({ day: today, ids: ['book', 'book', null] }), today)).toEqual(['book']);
});
