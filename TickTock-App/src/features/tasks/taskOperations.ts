import { workspaceGeneration } from '@/features/local/context';
import { shiftReminder } from '@/shared/lib/taskSchedule';
import type { RepeatOccurrence, Task } from '@/shared/types';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { completedDay } from './taskViews';

export function todayProgress(tasks: Task[], today: string) {
  let late = 0, remaining = 0, done = 0, early = 0;
  for (const task of tasks) {
    if (task.deleted) continue;
    if (task.completed) {
      if (completedDay(task) !== today) continue;
      if (task.date && task.date <= today) done++;
      else if (task.date > today) early++;
    } else if (task.date === today) remaining++;
    else if (task.date && task.date < today) late++;
  }
  return { kind: 'progress' as const, late, remaining, done, early, total: done + late + remaining };
}

export type Operation =
  | { kind: 'toggle'; tasks: Task[]; subtasks?: Task['subtasks'] }
  | { kind: 'plan'; tasks: Task[]; date: string }
  | { kind: 'remove'; tasks: Task[] };

export type TaskUndo = {
  epoch: number;
  kind: Operation['kind'];
  rows: { before: Task; after: Task; repeatCreated?: RepeatOccurrence }[];
  notices?: string[];
};

export function moveDate(task: Task, date: string): Partial<Task> {
  const updates: Partial<Task> = { date, repeatAnchor: null, repeatMonth: null };
  if (task.date && task.reminder) {
    const reminder = shiftReminder(task.reminder, task.date, date, task.scheduleZone);
    if (!reminder) throw Error('Invalid task reminder');
    updates.reminder = reminder;
    updates.reminderFired = false;
  }
  return updates;
}

function restoreSchedule(task: Task) {
  const { date, reminder, reminderFired, repeatAnchor, repeatMonth } = task;
  return { date, reminder, reminderFired, repeatAnchor: repeatAnchor ?? null, repeatMonth: repeatMonth ?? null };
}

// Reject stale selections and avoid reverting an intervening edit from another device.
function unchanged(t: Task, saved: Task) {
  return t.completed === saved.completed && t.deleted === saved.deleted && t.groupId === saved.groupId &&
    t.date === saved.date && t.reminder === saved.reminder && t.repeat === saved.repeat &&
    t.repeatAnchor === saved.repeatAnchor && t.repeatMonth === saved.repeatMonth &&
    t.scheduleZone === saved.scheduleZone;
}

export async function runTaskOperation(action: Operation | TaskUndo): Promise<TaskUndo> {
  const epoch = workspaceGeneration;
  const result: TaskUndo = { epoch, kind: action.kind, rows: [] };
  if ('epoch' in action && action.epoch !== epoch) return result;
  const store = useWorkspaceStore.getState;
  const find = (id: string) => store().tasks.find(t => t.id === id);
  const inputs = 'rows' in action ? action.rows.map(r => r.after) : action.tasks;
  const valid = (t: Task) => {
    const current = find(t.id);
    return current && unchanged(current, t);
  };
  function record(before: Task, repeatCreated?: RepeatOccurrence) {
    const after = find(before.id);
    if (after && epoch === workspaceGeneration) result.rows.push({ before, after, repeatCreated });
  }
  function onNotice(message: string) {
    const notices = result.notices ??= [];
    if (!notices.includes(message)) notices.push(message);
  }
  if (action.kind === 'remove') {
    const rows = inputs.filter(valid);
    const changed = new Set(await store().setTasksTrashed(rows.map(t => t.id), !('rows' in action)));
    for (const row of rows) if (changed.has(row.id)) record(row);
    return result;
  }
  // Repeating tasks may refresh the entire store. Serialize writes so a refresh
  // cannot discard the next task's optimistic change.
  for (const task of inputs) {
    if (epoch !== workspaceGeneration) break;
    if (!valid(task) || task.deleted) continue;
    const saved = 'rows' in action ? action.rows.find(r => r.after.id === task.id) : undefined;
    const original = saved?.before;
    try {
      if (action.kind === 'toggle') {
        if (saved && find(task.id)?.completedAt !== saved.after.completedAt) continue;
        if (JSON.stringify(find(task.id)?.subtasks) !== JSON.stringify(task.subtasks)) continue;
        let created: RepeatOccurrence | undefined;
        const success = await store().toggleComplete(task.id, original?.completedAt ?? undefined, {
          subtasks: original?.subtasks ?? ('subtasks' in action ? action.subtasks : undefined),
          undoRepeat: saved?.repeatCreated,
          onCreated: occurrence => { created = occurrence; },
          onNotice,
        });
        if (success) record(task, created);
      } else if (!task.completed) {
        // A same-day move would reset the repeat anchor and rearm a fired reminder.
        if ('date' in action && action.date === task.date) continue;
        const updates = 'date' in action ? moveDate(task, action.date) : restoreSchedule(original!);
        if (await store().updateTask(task.id, updates)) record(task);
      }
    } catch {
      // Continue with the other selected tasks. Only successful rows can be undone.
    }
  }
  return result;
}
