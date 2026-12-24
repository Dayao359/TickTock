import type { Task, TaskGroup } from '@/shared/types';

// Only the navigation layer needs an ID for the built-in list. Its tasks keep a null groupId.
export const defaultListId = '__ungrouped__';
export const listIdFor = (task: Pick<Task, 'groupId'>) => task.groupId || defaultListId;
export const groupIdFor = (listId?: string) => listId === defaultListId ? undefined : listId;

export function taskLists(groups: TaskGroup[], label: string): TaskGroup[] {
  return [{ id: defaultListId, label, color: '#3B82F6' }, ...groups];
}

export const agendaOrder = ['overdue', 'today', 'future'] as const;
export type AgendaKey = typeof agendaOrder[number];

export function agendaKey(date: string, today: string): AgendaKey {
  return date < today ? 'overdue' : date > today ? 'future' : 'today';
}

export function groupAgenda(tasks: Task[], today: string, leaving?: ReadonlySet<string>) {
  const sections: Record<AgendaKey, Task[]> = { overdue: [], today: [], future: [] };
  for (const task of tasks) {
    if (task.deleted || !task.date || (task.completed && !leaving?.has(task.id))) continue;
    sections[agendaKey(task.date, today)].push(task);
  }
  for (const key of agendaOrder) {
    sections[key].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.date.localeCompare(b.date));
  }
  return sections;
}

export function pendingCount(rows: Task[]) {
  return rows.reduce((count, task) => task.completed ? count : count + 1, 0);
}
