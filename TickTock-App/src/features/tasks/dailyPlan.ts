import type { Task } from '@/shared/types';
import { byDueTime, groupAgenda } from './taskViews';

// Some Android runtimes fall back to the device language even with an explicit zh-CN locale.
export function planDateLabel(day: string, locale: string, part: 'date' | 'short' | 'weekday' | 'full') {
  const value = new Date(day + 'T12:00:00Z');
  if (locale === 'zh-CN') {
    const week = '周' + '日一二三四五六'[value.getUTCDay()];
    const short = (value.getUTCMonth() + 1) + '月' + value.getUTCDate() + '日';
    if (part === 'weekday') return week;
    if (part === 'short') return short;
    return value.getUTCFullYear() + '年' + short + (part === 'full' ? ' ' + week : '');
  }
  const options: Intl.DateTimeFormatOptions = part === 'weekday' ? { weekday: 'short' }
    : { month: part === 'date' ? 'long' : 'short', day: 'numeric',
      year: part === 'short' ? undefined : 'numeric', weekday: part === 'full' ? 'short' : undefined };
  return value.toLocaleDateString(locale, { ...options, timeZone: 'UTC' });
}

export function readOrder(value: string | null, day: string): string[] {
  if (!value) return [];
  const saved = JSON.parse(value);
  if (saved?.day !== day || !Array.isArray(saved.ids)) return [];
  return Array.from(new Set<string>(saved.ids.filter((id: unknown) => typeof id === 'string' && id)));
}

// Completed/deleted IDs keep their slots so undo can restore the previous order.
export function reorderPlan(order: string[], visible: string[], from: number, to: number) {
  if (from === to || !visible[from] || !visible[to]) return order;
  const next = visible.slice();
  next.splice(to, 0, next.splice(from, 1)[0]);
  const moved = new Set(visible);
  let index = 0;
  return order.map(id => moved.has(id) ? next[index++] : id);
}

export function plannedAgenda(tasks: Task[], today: string, leaving: ReadonlySet<string>, order: string[]) {
  const byId = new Map(tasks.filter(t => !t.deleted && (!t.completed || leaving.has(t.id))).map(t => [t.id, t]));
  const plan = order.flatMap(id => byId.get(id) ?? []);
  const planned = new Set(plan.map(t => t.id));
  return { plan, ...groupAgenda(tasks.filter(t => !planned.has(t.id)), today, leaving) };
}

export function nextWeek(tasks: Task[], today: string, leaving?: ReadonlySet<string>) {
  const date = new Date(today + 'T12:00:00Z');
  const days = Array.from({ length: 7 }, () => {
    date.setUTCDate(date.getUTCDate() + 1);
    return { date: date.toISOString().slice(0, 10), rows: [] as Task[] };
  });
  const byDate = new Map(days.map(d => [d.date, d.rows]));
  for (const task of tasks) {
    if (!task.deleted && (!task.completed || leaving?.has(task.id))) byDate.get(task.date)?.push(task);
  }
  for (const day of days) day.rows.sort(byDueTime);
  return days;
}
