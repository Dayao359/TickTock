type Repeat = 'none' | 'daily' | 'weekday' | 'weekly' | 'monthly' | 'yearly';

const dayMs = 86400000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const dayDate = (d: string) => new Date(d + 'T00:00:00Z');

export function dayBit(date: string) {
  return 1 << dayDate(date).getUTCDay();
}

export function isCalendarDay(date: string) {
  const parsed = dayDate(date);
  return Number.isFinite(parsed.getTime()) && isoDay(parsed) === date;
}

export function nextDueDate(date: string, rule: Repeat, today = date, days = 0, anchor = Number(date.slice(8))) {
  if (rule === 'none') return date;
  const from = today > date ? today : date;
  const next = dayDate(from);
  if (rule === 'monthly' || rule === 'yearly') {
    const original = dayDate(date);
    next.setUTCDate(1);
    if (rule === 'yearly') next.setUTCMonth(original.getUTCMonth());
    const placeDay = () => {
      const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
      next.setUTCDate(Math.min(last, anchor));
    };
    placeDay();
    if (isoDay(next) <= from) {
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + (rule === 'monthly' ? 1 : 12));
      placeDay();
    }
  } else {
    const mask = rule === 'weekly' ? (days & 127) || dayBit(date) : rule === 'weekday' ? 62 : 127;
    do { next.setUTCDate(next.getUTCDate() + 1); } while (!(mask & (1 << next.getUTCDay())));
  }
  return isoDay(next);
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
  return wallTime(new Date(instant), zone).slice(0, 10);
}
