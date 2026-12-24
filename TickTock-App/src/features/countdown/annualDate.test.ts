import type { AnnualDate } from '@/shared/types';
import { alarmRows, changeCalendar, dayDifference, nextAnnual, occurrence, solarDay } from './annualDate';
import { countdownTarget } from './countdownDate';

const birthday: AnnualDate = { kind: 'birthday', lunar: true, year: 1970, month: 8, day: 15 };
const anniversary: AnnualDate = { kind: 'anniversary', lunar: false, year: 2021, month: 9, day: 18 };

test('lunar birthdays stay on today until midnight, then use the following lunar year', () => {
  expect(nextAnnual(birthday, '2026-09-25')).toEqual({ year: 2026, years: 56, day: '2026-09-25' });
  expect(nextAnnual(birthday, '2026-09-26')).toEqual({ year: 2027, years: 57, day: '2027-09-15' });
  expect(nextAnnual({ ...birthday, year: null }, '2026-09-10').years).toBeNull();
  expect(nextAnnual({ ...birthday, month: 12, day: 1 }, '2026-01-01').year).toBe(2025);
});

test('lunar leap months use the regular month in a non-leap year', () => {
  expect(solarDay({ year: 2025, month: -6, day: 1 }, true)).toBe('2025-07-25');
  expect(solarDay({ year: 2026, month: -6, day: 1 }, true)).toBe(solarDay({ year: 2026, month: 6, day: 1 }, true));
});

test('calendar conversion keeps the original date and optional birth year', () => {
  const today = '2026-09-10';
  expect(changeCalendar(changeCalendar(anniversary, today), today)).toEqual(anniversary);
  expect(changeCalendar({ ...birthday, year: null }, today)).toMatchObject({ year: null, lunar: false, month: 9, day: 25 });
});

test('a February 29 anniversary is clamped without losing the original day', () => {
  const leap = { ...anniversary, year: 2020, month: 2, day: 29 };
  expect(nextAnnual(leap, '2026-02-10')).toMatchObject({ day: '2026-02-28', years: 6 });
  expect(nextAnnual(leap, '2027-03-01')).toMatchObject({ day: '2028-02-29', years: 8 });
  expect(dayDifference('2027-01-01', '2026-12-31')).toBe(1);
});

test('ordinary events use calendar dates while annual events ignore a stale target year', () => {
  const event = { targetDate: '2021-09-18' };
  expect(occurrence(event, '2021-09-19').days).toBe(-1);
  expect(occurrence({ ...event, annual: anniversary }, '2026-09-10')).toMatchObject({ days: 8, years: 5 });
  expect(occurrence({ ...event, annual: { ...anniversary, year: 2029 } }, '2026-09-10')).toMatchObject({ years: 0, day: '2029-09-18' });
});

test('only an explicit time schedules alarms and future slots survive yearly rollover', () => {
  const event = { id: 'a', title: 'Birthday', color: '#dc506e', annual: birthday, targetDate: '2026-09-25' };
  expect(alarmRows(event, '2026-09-10')).toEqual([]);
  const timed = { ...event, targetDate: countdownTarget('2026-09-25', '07:35')! };
  const rows = alarmRows(timed, '2026-09-10');
  expect(rows.map(r => r.end)).toEqual([new Date(2026, 8, 25, 7, 35).getTime(), new Date(2027, 8, 15, 7, 35).getTime()]);
  expect(alarmRows(timed, '2026-09-26')[0]).toEqual(rows[1]);
});
