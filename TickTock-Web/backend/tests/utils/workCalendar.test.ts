import { adjustRestDay, dayBit, nextDueDate, schedulePreview } from '../../src/utils/taskSchedule';
import { dayInfo, installWorkCalendar, WORK_CALENDARS } from '../../src/utils/workCalendar';

test('each bundled annual calendar is also valid as a downloaded update', () => {
  for (const [year, data] of Object.entries(WORK_CALENDARS)) {
    expect(installWorkCalendar(Number(year), data)).toBe(true);
  }
  expect(dayInfo('2026-02-28').working).toBe(true);
  expect(dayInfo('2026-02-23').working).toBe(false);
  expect(dayInfo('2027-02-13').holiday).toBe('春节');
  expect(dayInfo('2028-02-14').estimated).toBe(true);
  expect(nextDueDate('2027-02-04', 'weekday', undefined, 0, 4, { legalWorkday: true })).toBe('2027-02-14');
  expect(nextDueDate('2027-02-04', 'weekday')).toBe('2027-02-05');
});

test('holiday adjustments leave the nominal monthly and annual anchors intact across boundaries', () => {
  const earlier = { restPolicy: 'previous' } as const;
  expect(nextDueDate('2026-09-01', 'monthly', undefined, 0, 1, earlier)).toBe('2026-09-30');
  expect(nextDueDate('2026-09-30', 'monthly', undefined, 0, 1, earlier)).toBe('2026-10-30');
  expect(nextDueDate('2026-12-31', 'yearly', undefined, 0, 1, { ...earlier, repeatMonth: 1 }))
    .toBe('2027-12-31');
  const later = { restPolicy: 'next' } as const;
  expect(nextDueDate('2026-01-02', 'monthly', undefined, 0, 31, later)).toBe('2026-02-02');
  expect(nextDueDate('2026-02-02', 'monthly', undefined, 0, 31, later)).toBe('2026-02-28');
  expect(nextDueDate('2026-02-28', 'monthly', undefined, 0, 31, later)).toBe('2026-03-31');
});

test('all four rest policies observe makeup days and keep the selected weekdays', () => {
  expect(adjustRestDay('2026-02-16', 'none')).toBe('2026-02-16');
  expect(adjustRestDay('2026-02-16', 'previous')).toBe('2026-02-14');
  expect(adjustRestDay('2026-02-16', 'next')).toBe('2026-02-24');
  expect(adjustRestDay('2026-02-16', 'skip')).toBeNull();
  const days = dayBit('2026-02-16');
  const previous = { restPolicy: 'previous' } as const;
  expect(schedulePreview('2026-02-16', 'weekly', days, 16, previous).map(row => row.actual))
    .toEqual(['2026-02-14', '2026-02-14', '2026-03-02']);
  expect(nextDueDate('2026-02-14', 'weekly', undefined, days, 16, previous)).toBe('2026-03-02');
  expect(nextDueDate('2026-02-09', 'weekly', undefined, days, 16, { restPolicy: 'skip' })).toBe('2026-03-02');
  expect(nextDueDate('2027-10-09', 'weekly', undefined, 64, 9, { restPolicy: 'skip' })).toBeNull();
});
