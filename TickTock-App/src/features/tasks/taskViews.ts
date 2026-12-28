import type { Task, TaskGroup } from '@/shared/types';

// Only the navigation layer needs an ID for the built-in list. Its tasks keep a null groupId.
export const defaultListId = '__ungrouped__';
export const listIdFor = (task: Pick<Task, 'groupId'>) => task.groupId || defaultListId;
export const groupIdFor = (listId?: string) => listId === defaultListId ? undefined : listId;

export function taskLists(groups: TaskGroup[], label: string): TaskGroup[] {
  return [{ id: defaultListId, label, color: '#3B82F6' }, ...groups];
}

export function matchesTask(task: Task, query: string) {
  return !query || task.title.toLowerCase().includes(query) ||
    task.tags.some(tag => tag.toLowerCase().includes(query));
}

export function searchAllLists(tasks: Task[], query: string) {
  const term = query.trim().toLowerCase();
  return term ? tasks.filter(task => !task.deleted && matchesTask(task, term)) : [];
}

export const agendaOrder = ['overdue', 'today', 'future', 'done'] as const;
export type AgendaKey = typeof agendaOrder[number];

export function agendaKey(date: string, today: string): AgendaKey {
  return date < today ? 'overdue' : date > today ? 'future' : 'today';
}

// The completion belongs to the device's local day, irrespective of the task's scheduled zone.
export function completedDay(task: Pick<Task, 'completedAt'>) {
  if (!task.completedAt) return '';
  const at = new Date(task.completedAt);
  if (!Number.isFinite(at.getTime())) return '';
  return [at.getFullYear(), String(at.getMonth() + 1).padStart(2, '0'), String(at.getDate()).padStart(2, '0')].join('-');
}

function reminderTime(task: Task) {
  const instant = Date.parse(task.reminder);
  return Number.isFinite(instant) ? instant : Number.MAX_SAFE_INTEGER;
}

export function byDueTime(a: Task, b: Task) {
  return Number(b.pinned) - Number(a.pinned) || a.date.localeCompare(b.date)
    || reminderTime(a) - reminderTime(b);
}

export function byCompletionTime(a: Task, b: Task) {
  return (Date.parse(b.completedAt ?? '') || 0) - (Date.parse(a.completedAt ?? '') || 0);
}

export function groupAgenda(tasks: Task[], today: string, leaving?: ReadonlySet<string>) {
  const sections: Record<AgendaKey, Task[]> = { overdue: [], today: [], future: [], done: [] };
  for (const task of tasks) {
    if (task.deleted) continue;
    if (task.completed && !leaving?.has(task.id)) {
      if (completedDay(task) === today) sections.done.push(task);
    } else if (task.date) {
      sections[agendaKey(task.date, today)].push(task);
    }
  }
  for (const key of agendaOrder) {
    sections[key].sort(key === 'done' ? byCompletionTime : byDueTime);
  }
  return sections;
}

export function pendingCount(rows: Task[]) {
  return rows.reduce((count, task) => task.completed ? count : count + 1, 0);
}
