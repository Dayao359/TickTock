import { normalizeTask } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { moveDate, runTaskOperation, todayProgress } from './taskOperations';

jest.mock('@/state/workspace/useWorkspaceStore', () => ({ useWorkspaceStore: { getState: jest.fn() } }));

const day = '2026-12-27';
const base = normalizeTask({ id: 'a', date: day, title: 'A' });
const late = { ...base, id: 'b', date: '2026-12-26' };
const done = { ...base, completed: true, completedAt: new Date(2026, 11, 27, 12).toISOString() };

it('counts overdue tasks immediately, excludes early completions and previous days', () => {
  const items = [late, done, { ...done, date: '2026-12-30' }, { ...done, deleted: true },
    { ...done, completedAt: new Date(2026, 11, 26, 12).toISOString() }];
  expect(todayProgress(items, day)).toMatchObject({ done: 1, late: 1, remaining: 0, early: 1, total: 2 });
  expect(todayProgress(items, '2026-12-28')).toMatchObject({ done: 0, late: 1, early: 0, total: 1 });
});

it('keeps reminder lead time and resets the recurrence anchor when moving dates', () => {
  const t = { ...base, repeatAnchor: 27, reminder: '2026-12-26T01:00:00.000Z', scheduleZone: 'Asia/Shanghai' };
  const next = moveDate(t, '2027-01-01');
  expect(next).toMatchObject({ repeatAnchor: null, repeatMonth: null, reminderFired: false });
  expect(Date.parse(next.reminder!)).toBe(Date.parse('2026-12-31T01:00:00.000Z'));
});

function mockStore() {
  const tasks = [base, late];
  const updateTask = jest.fn(async (id: string, changes: Partial<typeof base>) => {
    if (id !== base.id) return false;
    tasks[0] = { ...tasks[0], ...changes };
    return true;
  });
  const setTasksTrashed = jest.fn(async (ids: string[], deleted: boolean) => {
    tasks[0] = { ...tasks[0], deleted };
    return [ids[0]];
  });
  (useWorkspaceStore.getState as jest.Mock).mockReturnValue({ tasks, updateTask, setTasksTrashed });
  return { tasks, updateTask, setTasksTrashed };
}

it('reschedules and undoes only tasks whose dates actually change', async () => {
  const { tasks, updateTask } = mockStore();
  const date = '2027-01-01';
  const unchanged = normalizeTask({
    id: late.id, date, repeat: 'yearly', repeatMonth: 12, repeatAnchor: 31,
    reminder: '2026-12-31T01:00:00.000Z', reminderFired: true, scheduleZone: 'Asia/Shanghai',
  });
  tasks[1] = unchanged;
  const undo = await runTaskOperation({ kind: 'plan', tasks: [...tasks], date });
  expect(undo.rows.map(row => row.before.id)).toEqual([base.id]);
  expect(tasks[0].date).toBe(date);
  expect(tasks[1]).toBe(unchanged);
  await runTaskOperation(undo);
  expect(tasks).toEqual([base, unchanged]);
  expect(updateTask.mock.calls.map(([id]) => id)).toEqual([base.id, base.id]);
});

it('does not save or create an undo entry for an unchanged date', async () => {
  const { updateTask } = mockStore();
  const result = await runTaskOperation({ kind: 'plan', tasks: [base], date: base.date });
  expect(updateTask).not.toHaveBeenCalled();
  expect(result.rows).toHaveLength(0);
});

it('undo only touches acknowledged updates and skips concurrent edits', async () => {
  const { tasks, updateTask } = mockStore();
  const undo = await runTaskOperation({ kind: 'plan', tasks: [base, late], date: '2026-12-30' });
  expect(undo.rows.map(row => row.after.id)).toEqual(['a']);
  tasks[0] = { ...tasks[0], date: '2027-01-01' };
  expect((await runTaskOperation(undo)).rows).toHaveLength(0);
  expect(updateTask).toHaveBeenCalledTimes(2);
});

it('restores only tasks actually moved to the trash', async () => {
  const { setTasksTrashed } = mockStore();
  const undo = await runTaskOperation({ kind: 'remove', tasks: [base, late] });
  await runTaskOperation(undo);
  expect(setTasksTrashed.mock.calls).toEqual([[['a', 'b'], true], [['a'], false]]);
});
