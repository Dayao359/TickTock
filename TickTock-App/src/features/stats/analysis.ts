import type { HabitCard } from '@/features/countdown/habits';
import type { FocusSession, Task } from '@/shared/types';
import { calendarDay } from '@/features/local/habitProgress';

// Represent dates by calendar ordinals. Never add 24h to a local midnight across DST.
const dayMs = 86400000;
export const ordinal = (date: string) => Date.parse(date.slice(0, 10) + 'T00:00:00Z') / dayMs;
export const stamp = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
export const localDay = (date = new Date()) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs;
export const weekday = (day: number) => (((day + 3) % 7) + 7) % 7;
export const monday = (day: number) => day - weekday(day);
export function month(day: number, offset = 0) {
  const d = new Date(day * dayMs);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1) / dayMs;
}
export type Range = { from: number; to: number };
export type Period = 'today' | 'week' | 'month' | 'custom';
export function interval(period: Period, today: number, custom: Range): Range {
  if (period === 'custom') return custom;
  return {
    from: period === 'week' ? monday(today) : period === 'month' ? month(today) : today,
    to: today,
  };
}
export const rate = (n: number, d: number) => (d ? Math.round((100 * n) / d) : null);
const span = (from: number, to: number) => Math.max(0, to - from + 1);
export function insight(card: HabitCard) {
  const today = ordinal(card.today);
  const weekly = card.countMode === 'weekly',
    minimum = card.countMode === 'daily' ? card.targetCount : 1;
  const counts = new Map<number, number>();
  const weeks = new Map<number, number>();
  let start = today;
  for (const entry of card.history) {
    const day = ordinal(entry.day);
    if (!Number.isFinite(day) || day > today || entry.count < 1) continue;
    counts.set(day, entry.count);
    start = Math.min(start, day);
    const w = monday(day);
    weeks.set(w, (weeks.get(w) ?? 0) + 1);
  }
  // Cards stop accepting check-ins after completion. Do not accumulate failures afterwards.
  const end = card.completedAt
    ? Math.min(today, ordinal(calendarDay(new Date(card.completedAt), card.timeZone)))
    : today;
  const first = weekly ? monday(start) : start,
    last = weekly ? monday(end) : end,
    step = weekly ? 7 : 1;
  const checked = (day: number) => (counts.get(day) ?? 0) >= minimum;
  const qualified = (d: number) => (weekly ? (weeks.get(d) ?? 0) >= card.targetCount : checked(d));
  const windowSize = weekly ? 8 : 28;
  const closed = card.completedAt || end < today ? last : last - step;
  const base = Math.max(first, closed - (windowSize - 1) * step);
  let current = 0,
    longest = 0,
    total = 0,
    recent = 0,
    samples = 0;
  for (let d = first; d <= last; d += step) {
    const ok = qualified(d);
    if (ok) {
      current++;
      total++;
      longest = Math.max(longest, current);
    } else if (d <= closed) current = 0;
    if (d >= base && d <= closed) {
      samples++;
      if (ok) recent++;
    }
  }
  // A weekly goal is earned once per Monday–Sunday cycle. Only count the
  // intersecting weeks, even for a partial-week selection.
  function within(range: Range) {
    const from = Math.max(range.from, start),
      to = Math.min(range.to, end);
    let hits = 0,
      eligible = 0,
      entries = 0;
    if (from <= to) {
      const a = weekly ? monday(from) : from,
        b = weekly ? monday(to) : to;
      eligible = (b - a) / step + 1;
      for (let d = a; d <= b; d += step) {
        // For a historical cutoff inside a week, later check-ins haven't occurred yet.
        if (weekly && d + 6 > to) {
          let days = 0;
          for (let i = d; i <= to; i++) if (checked(i)) days++;
          if (days >= card.targetCount) hits++;
        } else if (qualified(d)) hits++;
      }
      for (const [day, n] of counts) if (day >= from && day <= to) entries += n;
    }
    return { hits, eligible, entries, percent: rate(hits, eligible) };
  }
  // Distributions use closed days. Weekly cards show check-in frequency by weekday.
  const byDay = Array.from({ length: 7 }, () => ({ hits: 0, n: 0 }));
  const byMonth = Array.from({ length: 6 }, (_, i) => ({
    day: month(today, i - 5),
    hits: 0,
    n: 0,
  }));
  for (let d = start; d <= Math.min(end, today - 1); d++) {
    const item = byDay[weekday(d)];
    item.n++;
    if (checked(d)) item.hits++;
  }
  for (const item of byMonth) {
    const a = Math.max(first, item.day),
      b = Math.min(closed, month(item.day, 1) - 1);
    for (let d = weekly ? monday(a + 6) : a; d <= b; d += step) {
      item.n++;
      if (qualified(d)) item.hits++;
    }
  }
  return {
    card,
    today,
    start,
    end,
    counts,
    weekly,
    minimum,
    checked,
    within,
    current,
    longest,
    total,
    recent,
    samples,
    strength: rate(recent, samples),
    byDay,
    byMonth,
    weekCount: weeks.get(monday(today)) ?? 0,
  };
}
export type Insight = ReturnType<typeof insight>;
export type Session = Pick<FocusSession, 'duration' | 'startedAt' | 'taskId'> & {
  taskName?: string;
};
export type WorkTask = Pick<
  Task,
  | 'id'
  | 'title'
  | 'date'
  | 'createdAt'
  | 'completedAt'
  | 'completed'
  | 'deleted'
  | 'groupId'
  | 'priority'
>;
export function analyze(tasks: WorkTask[], sessions: Session[], range: Range) {
  const { from, to } = range,
    days = span(from, to);
  const stride = Math.max(1, Math.ceil(days / 7));
  const hourly = days === 1;
  const hours = [0, 9, 12, 14, 18, 20, 24];
  const buckets = Array.from({ length: hourly ? 6 : Math.ceil(days / stride) }, (_, i) => ({
    from: hourly ? from : from + i * stride,
    to: hourly ? to : Math.min(to, from + (i + 1) * stride - 1),
    hours: hourly ? [hours[i], hours[i + 1]] : null,
    done: 0,
    seconds: 0,
  }));
  const bucket = (day: number, time: Date) =>
    buckets[
      hourly ? hours.findIndex((h) => h > time.getHours()) - 1 : Math.floor((day - from) / stride)
    ];
  let done = 0,
    todo = 0,
    seconds = 0,
    count = 0;
  const groups = new Map<string, number>(),
    effort = new Map<string, number>(),
    priority = { high: 0, medium: 0, low: 0, none: 0 };
  const names = new Map(tasks.map((t) => [t.id, t.title]));
  for (const task of tasks) {
    if (task.deleted) continue;
    const time = new Date((task.completed && task.completedAt) || task.createdAt);
    const dated =
      task.completed && task.completedAt
        ? localDay(time)
        : task.date
          ? ordinal(task.date)
          : localDay(time);
    if (!(dated >= from && dated <= to)) continue;
    priority[task.priority]++;
    if (!task.completed) {
      todo++;
      continue;
    }
    done++;
    // Older records without a completion time have a day, but no reliable hour.
    if (!hourly || task.completedAt) bucket(dated, time).done++;
    const key = task.groupId ?? '';
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  for (const s of sessions) {
    const start = new Date(s.startedAt),
      day = localDay(start);
    if (!(day >= from && day <= to && s.duration > 0 && Number.isFinite(s.duration))) continue;
    count++;
    seconds += s.duration;
    bucket(day, start).seconds += s.duration;
    const key = s.taskId ?? '';
    if (s.taskName) names.set(key, s.taskName);
    effort.set(key, (effort.get(key) ?? 0) + s.duration);
  }
  return {
    buckets,
    done,
    todo,
    seconds,
    count,
    groups,
    effort,
    priority,
    names,
    completion: rate(done, done + todo),
    unknownTime: done - buckets.reduce((n, b) => n + b.done, 0),
  };
}
export type Report = ReturnType<typeof analyze>;
