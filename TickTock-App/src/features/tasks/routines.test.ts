import { normalizeTask } from '@/shared/lib/taskUtils';
import { due, fromTask, newInstance, readTemplates } from './routines';

const date = '2026-12-28';
const next = '2026-12-29';
test('presets do not insert tasks until activated and a receipt survives deletion and reload', () => {
  const list = readTemplates(null);
  expect(list.filter(t => due(t, date))).toHaveLength(0);
  const enabled = { ...list[0], daily: true };
  expect(due(enabled, date)).toBe(true);
  const [created] = readTemplates(JSON.stringify([{ ...enabled, lastDay: date, lastTask: 'removed' }]));
  expect(due(created, date)).toBe(false);
  expect(due(created, next)).toBe(true);
  expect(due({ ...created, daily: false }, next)).toBe(false);
});

test('temporary edits and future template changes are independent', () => {
  const morning = readTemplates(null)[0];
  const first = newInstance(morning, date, 'one');
  first.subtasks!.slice(0, 3).forEach(s => { s.completed = true; });
  first.subtasks!.pop();
  expect(morning.steps).toHaveLength(6);
  morning.steps.push('New');
  const second = newInstance(morning, next, 'two');
  expect(first.subtasks).toHaveLength(5);
  expect(first.subtasks!.filter(s => s.completed)).toHaveLength(3);
  expect(second.subtasks).toHaveLength(7);
  expect(second.subtasks!.every(s => !s.completed)).toBe(true);
  expect(second.subtasks![0].id).not.toBe(first.subtasks![0].id);
});

test('on-demand copies keep the list and reset progress without copying attachments', () => {
  const base = normalizeTask({ id: 'old', title: '旅行清单', groupId: 'work', attachments: ['private'],
    subtasks: [{ id: 'a', title: '证件', completed: true }] });
  const copy = fromTask(base, 'saved');
  const task = newInstance(copy, date, 'fresh');
  expect(copy.groupId).toBe('work');
  expect(due(copy, next)).toBe(false);
  expect(task.attachments).toEqual([]);
  expect(task.subtasks).toEqual([{ id: 'fresh.0', title: '证件', completed: false }]);
});
