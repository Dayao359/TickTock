const dayPattern = /^\d{4}-\d\d-\d\d$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
// Older clients saved calendar days or full ISO timestamps (including midnight UTC).
// Only the minute-precision ISO offset form is written by the alarm time picker.
const alarmPattern = /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d[+-]\d\d:\d\d$/;
const two = (n: number) => String(n).padStart(2, '0');
export const localDay = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const localTime = (d: Date) => two(d.getHours()) + ':' + two(d.getMinutes());

export function countdownDate(target = '') {
  if (alarmPattern.test(target)) {
    const d = new Date(target);
    if (Number.isFinite(d.getTime())) return { day: localDay(d), time: localTime(d), end: d.getTime() };
  }
  return { day: target.slice(0, 10), time: '', end: null };
}

export function countdownTarget(day: string, time: string, original?: string): string | null {
  const previous = countdownDate(original);
  if (original && previous.day === day && previous.time === time) return original;
  if (!dayPattern.test(day)) return null;
  if (!time) return day;
  if (!timePattern.test(time)) return null;
  const [year, month, date] = day.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const d = new Date(year, month - 1, date, hour, minute);
  // Reject nonexistent spring-forward times instead of moving the alarm an hour later.
  if (localDay(d) !== day || localTime(d) !== time) return null;
  const offset = -d.getTimezoneOffset();
  const zone = (offset < 0 ? '-' : '+') + two(Math.floor(Math.abs(offset) / 60)) + ':' + two(Math.abs(offset) % 60);
  return day + 'T' + time + zone;
}
