import { dayInfo, nextMakeupDay } from './workCalendar';

type Repeat = 'none' | 'daily' | 'weekday' | 'weekly' | 'monthly' | 'yearly' | 'completion';
export type RepeatUnit = 'day' | 'week' | 'month' | 'year';
export const completionLimits = { day: 365, week: 52, month: 24, year: 10 } as const;
export type RestPolicy = 'none' | 'previous' | 'next' | 'skip';
export type ScheduleOptions = {
  legalWorkday?: boolean;
  restPolicy?: RestPolicy;
  repeatMonth?: number | null;
  repeatInterval?: number;
  repeatUnit?: RepeatUnit;
};

const dayMs = 86400000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const dayDate = (d: string) => new Date(d + 'T00:00:00Z');
const addDay = (date: string, step = 1) => isoDay(new Date(dayDate(date).getTime() + step * dayMs));

export function dayBit(date: string) {
  return 1 << dayDate(date).getUTCDay();
}

export function isCalendarDay(date: string) {
  const parsed = dayDate(date);
  return Number.isFinite(parsed.getTime()) && isoDay(parsed) === date;
}

export function adjustRestDay(date: string, policy: RestPolicy): string | null {
  if (policy === 'none' || dayInfo(date).working) return date;
  if (policy === 'skip') return null;
  const step = policy === 'previous' ? -1 : 1;
  let candidate = date;
  do {
    candidate = addDay(candidate, step);
    if (!isCalendarDay(candidate)) return null;
  } while (!dayInfo(candidate).working);
  return candidate;
}

function policyFor(rule: Repeat, options: ScheduleOptions): RestPolicy {
  return rule === 'weekly' || rule === 'monthly' || rule === 'yearly' ? options.restPolicy ?? 'none' : 'none';
}

// Always start from completion, even when an earlier interval was clamped or skipped.
function afterCompletion(base: Date, unit: RepeatUnit, amount: number) {
  const target = new Date(base);
  if (unit === 'month' || unit === 'year') {
    const months = unit === 'year' ? amount * 12 : amount;
    target.setUTCMonth(base.getUTCMonth() + months + 1, 0);
    target.setUTCDate(Math.min(base.getUTCDate(), target.getUTCDate()));
  } else {
    target.setUTCDate(base.getUTCDate() + amount * (unit === 'week' ? 7 : 1));
  }
  return target.getUTCFullYear() <= 9999 ? isoDay(target) : '';
}

export function completionPreview(completedDay: string, options: ScheduleOptions = {}):
  { nominal: string; actual: string | null; skipped: number } {
  if (!isCalendarDay(completedDay)) return { nominal: '', actual: null, skipped: 0 };
  const base = dayDate(completedDay);
  const { repeatUnit = 'day', repeatInterval = 7, restPolicy = 'none' } = options;
  const interval = Number.isInteger(repeatInterval)
    ? Math.max(1, Math.min(completionLimits[repeatUnit], repeatInterval)) : 7;
  const nominal = afterCompletion(base, repeatUnit, interval);
  if (!nominal) return { nominal, actual: null, skipped: 0 };
  if (restPolicy !== 'skip') {
    let actual = adjustRestDay(nominal, restPolicy);
    if (actual && actual <= completedDay) actual = adjustRestDay(nominal, 'next');
    return { nominal, actual, skipped: 0 };
  }

  // A multiple of seven days can be locked to a weekend forever. Only a
  // published makeup day at an exact interval can then produce a next task.
  const stepDays = repeatUnit === 'week' ? interval * 7 : repeatUnit === 'day' ? interval : 0;
  const mask = dayBit(completedDay);
  if (stepDays && stepDays % 7 === 0 && (mask & 65)) {
    for (let date = nextMakeupDay(completedDay, mask); date; date = nextMakeupDay(date, mask)) {
      const periods = (dayDate(date).getTime() - base.getTime()) / (dayMs * stepDays);
      if (Number.isInteger(periods)) return { nominal, actual: date, skipped: periods - 1 };
    }
    return { nominal, actual: null, skipped: 1 };
  }

  let skipped = 0;
  let candidate = nominal;
  while (candidate && !dayInfo(candidate).working) {
    skipped++;
    candidate = afterCompletion(base, repeatUnit, interval * (skipped + 1));
  }
  return { nominal, actual: candidate || null, skipped };
}

// Always advance the original series, independently of where its previous execution landed.
function* nominalDates(start: string, rule: Repeat, mask: number, anchor: number, month: number, legal: boolean) {
  if (rule === 'none' || !isCalendarDay(start)) return;
  const cursor = dayDate(start);
  if (rule === 'monthly' || rule === 'yearly') {
    const stride = rule === 'monthly' ? 1 : 12;
    cursor.setUTCDate(1);
    if (rule === 'yearly') cursor.setUTCMonth(month - 1);
    while (cursor.getUTCFullYear() <= 9999) {
      const end = new Date(cursor);
      end.setUTCMonth(cursor.getUTCMonth() + 1, 0);
      end.setUTCDate(Math.min(anchor, end.getUTCDate()));
      const date = isoDay(end);
      if (date >= start) yield date;
      cursor.setUTCMonth(cursor.getUTCMonth() + stride);
    }
    return;
  }
  while (cursor.getUTCFullYear() <= 9999) {
    const date = isoDay(cursor);
    const bit = 1 << cursor.getUTCDay();
    if (rule === 'weekday' ? (legal ? dayInfo(date).working : bit & 62)
        : rule === 'weekly' ? bit & mask : true) yield date;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
}

function series(start: string, date: string, rule: Repeat, days: number, anchor: number, options: ScheduleOptions) {
  const month = options.repeatMonth || Number(date.slice(5, 7));
  return nominalDates(start, rule, (days & 127) || dayBit(date), anchor || Number(date.slice(8)),
    month, !!options.legalWorkday);
}

export function schedulePreview(date: string, rule: Repeat, days: number, anchor: number,
  options: ScheduleOptions = {}, count = 3) {
  const rows: { nominal: string; actual: string | null }[] = [];
  if (!isCalendarDay(date) || !Number.isInteger(count) || count < 1) return rows;
  if (rule === 'completion') {
    const { nominal, actual } = completionPreview(date, options);
    return nominal ? [{ nominal, actual }] : [];
  }
  const policy = policyFor(rule, options);
  const start = rule === 'weekday' ? addDay(date) : date;
  for (const nominal of series(start, date, rule, days, anchor, options)) {
    rows.push({ nominal, actual: adjustRestDay(nominal, policy) });
    if (rows.length === count) break;
  }
  return rows;
}

export function nextDueDate(date: string, rule: Repeat, today?: string, days?: number, anchor?: number): string;
export function nextDueDate(date: string, rule: Repeat, today: string | undefined, days: number | undefined,
  anchor: number | undefined, options: ScheduleOptions): string | null;
export function nextDueDate(date: string, rule: Repeat, today = date, days = 0,
  anchor = Number(date.slice(8)), options: ScheduleOptions = {}): string | null {
  if (rule === 'none') return date;
  if (rule === 'completion') return completionPreview(today, options).actual;
  const from = today > date ? today : date;
  if (!isCalendarDay(date) || !isCalendarDay(from)) return null;
  const policy = policyFor(rule, options);
  const mask = (days & 127) || dayBit(date);
  if (rule === 'weekly' && policy === 'skip' && !(mask & 62)) return nextMakeupDay(from, mask);

  // A nominal date during an ongoing break may still be due after today. Never
  // replay the current task, and collapse all nominal dates shifted to its date.
  const beforeBreak = policy === 'next' ? adjustRestDay(from, 'previous') : from;
  const start = addDay(beforeBreak && beforeBreak > date ? beforeBreak : date);
  for (const nominal of series(start, date, rule, days, anchor, options)) {
    const actual = adjustRestDay(nominal, policy);
    if (actual && actual > from) return actual;
  }
  return null;
}

// Calendar arithmetic is performed on wall-clock fields, independently of the server zone.
function wallTime(instant: Date, timeZone?: string | null) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone: timeZone ?? undefined, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const parts = Object.fromEntries(format.formatToParts(instant).map(p => [p.type, p.value]));
  return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute + ':' + parts.second;
}

export function todayInZone(timeZone?: string | null) {
  return wallTime(new Date(), timeZone).slice(0, 10);
}

export function dayInZone(instant: string, zone?: string | null) {
  const date = new Date(instant);
  return Number.isFinite(date.getTime()) ? wallTime(date, zone).slice(0, 10) : '';
}

export function reminderAt(wall: string, timeZone?: string | null) {
  const target = Date.parse(wall + 'Z');
  if (!Number.isFinite(target)) return '';
  let stamp = target;
  let last = NaN;
  // Offset changes around DST are resolved from the actual target, including half-hour zones.
  for (let i = 0; i < 4; i++) {
    const delta = target - Date.parse(wallTime(new Date(stamp), timeZone) + 'Z');
    if (!delta) break;
    const adjusted = stamp + delta;
    if (adjusted === last) { stamp = Math.max(stamp, adjusted); break; }
    last = stamp;
    stamp = adjusted;
  }
  return new Date(stamp).toISOString();
}

export function shiftReminder(reminder: string | null | undefined, from: string, to: string, zone?: string | null) {
  if (!reminder || !Number.isFinite(Date.parse(reminder))) return null;
  const local = wallTime(new Date(reminder), zone);
  const offset = (dayDate(to).getTime() - dayDate(from).getTime()) / dayMs;
  const newDay = dayDate(local.slice(0, 10));
  newDay.setUTCDate(newDay.getUTCDate() + offset);
  return reminderAt(isoDay(newDay) + local.slice(10), zone);
}

export function reminderClock(instant: string, zone?: string | null) {
  return wallTime(new Date(instant), zone).slice(11, 16);
}

export function reminderDay(instant: string, zone?: string | null) {
  return dayInZone(instant, zone);
}
