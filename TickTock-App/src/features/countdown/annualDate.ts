import { LunarYear, Solar } from 'lunar-typescript';
import type { AnnualDate, CountdownEvent } from '@/shared/types';
import { countdownDate, countdownTarget, localDay } from './countdownDate';

export type CalendarDay = { year: number; month: number; day: number };
export type CountdownKind = 'countdown' | AnnualDate['kind'];
export const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: CalendarDay) => [d.year, pad(d.month), pad(d.day)].join('-');
export function parseDay(value: string): CalendarDay {
  const [year, month, day] = value.split('-').map(Number);
  return { year, month, day };
}

// Avoid calculating astronomical data for every card when a list spans two lunar years.
const years = new Map<number, LunarYear>();
function lunarYear(year: number) {
  let result = years.get(year);
  if (!result) {
    result = LunarYear.fromYear(year);
    if (years.size >= 12) years.delete(years.keys().next().value!);
    years.set(year, result);
  }
  return result;
}

export function monthChoices(year: number, lunar: boolean) {
  return lunar ? lunarYear(year).getMonthsInYear().map(m => m.getMonth()) :
    Array.from({ length: 12 }, (_, i) => i + 1);
}

function lunarMonth(year: number, month: number) {
  const calendar = lunarYear(year);
  // Observe the regular month in years without the requested leap month.
  return calendar.getMonth(month) ?? calendar.getMonth(Math.abs(month))!;
}

export function monthDays(year: number | null, month: number, lunar: boolean) {
  if (lunar) return year === null ? 30 : lunarMonth(year, month).getDayCount();
  return new Date(Date.UTC(year ?? 2000, month, 0)).getUTCDate();
}

export function asLunar({ year, month, day }: CalendarDay): CalendarDay {
  const d = Solar.fromYmd(year, month, day).getLunar();
  return { year: d.getYear(), month: d.getMonth(), day: d.getDay() };
}

export function solarDay(date: CalendarDay, lunar: boolean): string {
  const { year, month, day } = date;
  if (!lunar) return isoDay({ year, month, day: Math.min(day, monthDays(year, month, false)) });
  const m = lunarMonth(year, month);
  return Solar.fromJulianDay(m.getFirstJulianDay() + Math.min(day, m.getDayCount()) - 1).toYmd();
}

export function nextAnnual(date: AnnualDate, today: string) {
  const start = Number(today.slice(0, 4));
  // The last lunar month can fall in January or February of the following Gregorian year.
  let year = Math.max(start - Number(date.lunar), date.year ?? 0);
  let day = solarDay({ ...date, year }, date.lunar);
  while (day < today) {
    year++;
    day = solarDay({ ...date, year }, date.lunar);
  }
  return { day, year, years: date.year === null ? null : year - date.year };
}

export function changeCalendar(rule: AnnualDate, today: string): AnnualDate {
  const actual = rule.year === null ? nextAnnual(rule, today).day :
    solarDay({ ...rule, year: rule.year }, rule.lunar);
  const solar = parseDay(actual);
  const next = rule.lunar ? solar : asLunar(solar);
  return { ...next, lunar: !rule.lunar, kind: rule.kind, year: rule.year === null ? null : next.year };
}

export const dayDifference = (day: string, today: string) =>
  Math.round((Date.parse(day) - Date.parse(today)) / 86400000);

export function occurrence(event: Pick<CountdownEvent, 'annual' | 'targetDate'>, today: string) {
  const original = countdownDate(event.targetDate);
  const annual = event.annual && nextAnnual(event.annual, today);
  const day = annual?.day ?? original.day;
  return { day, time: original.time, years: annual?.years, days: dayDifference(day, today) };
}

export function alarmRows(event: CountdownEvent, today: string) {
  const { time, end } = countdownDate(event.targetDate);
  const { annual, id, title } = event;
  if (end === null) return [];
  if (!annual) return [{ id, title, end }];
  // Keep next year's alarm scheduled even if the app is closed when this one rings.
  const next = nextAnnual(annual, today);
  return [next.day, solarDay({ ...annual, year: next.year + 1 }, annual.lunar)].flatMap(day => {
    const target = countdownTarget(day, time);
    return target ? [{ id: id + ':annual:' + day, title, end: Date.parse(target) }] : [];
  });
}

export function currentDay() {
  return localDay(new Date());
}
