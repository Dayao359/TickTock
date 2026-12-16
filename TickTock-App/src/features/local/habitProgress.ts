import { habitSchema } from './model';

export function storedHabit(raw: Record<string, unknown>) {
  const h = habitSchema.parse(raw);
  // Older builds left claimed cards complete even when an undo took them below their target.
  if (h.completedAt && h.claimedAt && !h.keepCompletionAfterGoalEdit) {
    const earnedDay = calendarDay(new Date(h.completedAt), h.timeZone);
    if (!habitProgress(h, h.entries, earnedDay).eligible) h.completedAt = null;
  }
  return h;
}

interface Goal {
  countMode: string;
  dayMode: string;
  targetCount: number;
  targetDays: number;
}

export function calendarDay(now: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  return ['year', 'month', 'day'].map((key) => parts.find((p) => p.type === key)!.value).join('-');
}

// UTC day ordinals keep adjacent calendar dates one day apart across DST.
const ordinal = (day: string) => Date.parse(day + 'T00:00:00Z') / 86400000;

export function habitProgress(goal: Goal, entries: { day: string }[], today: string) {
  const counts = new Map<string, number>();
  for (const { day } of entries) counts.set(day, (counts.get(day) ?? 0) + 1);
  const history = [...counts]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([day, count]) => ({ day, count }));
  const dailyMinimum = goal.countMode === 'daily' ? goal.targetCount : 1;
  if (goal.countMode === 'weekly') {
    // 1970-01-01 was a Thursday. Bucket local calendar dates by their Monday.
    const monday = (day: string) => Math.floor((ordinal(day) + 3) / 7) * 7 - 3;
    const thisMonday = monday(today);
    const weeks = new Map<number, number>();
    for (const { day } of history) {
      const start = monday(day);
      weeks.set(start, (weeks.get(start) ?? 0) + 1);
    }
    const qualifiedWeeks = [...weeks.values()].filter(days => days >= goal.targetCount).length;
    const week = Array.from({ length: 7 }, (_, i) => {
      const day = new Date((thisMonday + i) * 86400000).toISOString().slice(0, 10);
      return { day, checked: counts.has(day) };
    });
    return {
      todayCount: counts.get(today) ?? 0, totalCount: entries.length, days: history.length, history,
      week, qualifiedWeeks, eligible: goal.targetDays > 0 && qualifiedWeeks >= goal.targetDays,
    };
  }
  const qualified = history.filter((d) => d.count >= dailyMinimum);
  let days = qualified.length;
  if (goal.dayMode === 'streak') {
    days = 0;
    let expected = ordinal(today) - ((counts.get(today) ?? 0) < dailyMinimum ? 1 : 0);
    for (const { day } of qualified) {
      if (ordinal(day) !== expected) break;
      days++;
      expected--;
    }
  }
  const eligible =
    days >= goal.targetDays && (goal.countMode === 'daily' || entries.length >= goal.targetCount);
  return {
    todayCount: counts.get(today) ?? 0,
    totalCount: entries.length,
    days,
    eligible,
    history,
  };
}
