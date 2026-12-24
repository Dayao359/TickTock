import { dayBit, nextDueDate, schedulePreview } from '../taskSchedule';
import { dayInfo, installWorkCalendar, WORK_CALENDARS } from '../workCalendar';

test('the legal calendar opts into rest and makeup dates, retaining legacy Mon–Fri schedules', () => {
  const legal = { legalWorkday: true };
  expect(nextDueDate('2026-02-13', 'weekday')).toBe('2026-02-16');
  expect(nextDueDate('2026-02-13', 'weekday', undefined, 0, 13, legal)).toBe('2026-02-14');
  expect(nextDueDate('2026-02-14', 'weekday', undefined, 0, 14, legal)).toBe('2026-02-24');
  expect(schedulePreview('2027-02-04', 'weekday', 0, 4, legal).map(row => row.actual))
    .toEqual(['2027-02-14', '2027-02-15', '2027-02-16']);
  expect(dayInfo('2027-01-31')).toEqual({ holiday: null, working: true, makeup: true, estimated: false });
  expect(dayInfo('2025-02-03')).toMatchObject({ holiday: '春节', working: false });
  expect(dayInfo('2028-01-03')).toMatchObject({ working: true, estimated: true });
});

test('preview preserves nominal dates, including skipped occurrences, and handles leap years', () => {
  expect(schedulePreview('2026-01-16', 'monthly', 0, 16, { restPolicy: 'previous' })).toEqual([
    { nominal: '2026-01-16', actual: '2026-01-16' },
    { nominal: '2026-02-16', actual: '2026-02-14' },
    { nominal: '2026-03-16', actual: '2026-03-16' },
  ]);
  expect(schedulePreview('2024-10-01', 'yearly', 0, 1, { restPolicy: 'next', repeatMonth: 10 })
    .map(row => row.actual)).toEqual(['2024-10-08', '2025-10-09', '2026-10-08']);
  expect(schedulePreview('2026-09-28', 'weekly', dayBit('2026-09-28'), 28, { restPolicy: 'skip' })
    .map(row => row.actual)).toEqual(['2026-09-28', null, '2026-10-12']);
  expect(schedulePreview('2027-02-28', 'yearly', 0, 29, { repeatMonth: 2 }, 2)
    .map(row => row.nominal)).toEqual(['2027-02-28', '2028-02-29']);
  expect(schedulePreview('', 'weekly', 0, 1)).toEqual([]);
});

test('a deferred holiday block produces only one task, including after late completion during the break', () => {
  const days = dayBit('2026-10-01') | dayBit('2026-10-02');
  const policy = { restPolicy: 'next' } as const;
  expect(schedulePreview('2026-10-01', 'weekly', days, 1, policy)
    .map(row => row.actual)).toEqual(['2026-10-08', '2026-10-08', '2026-10-08']);
  expect(nextDueDate('2026-09-25', 'weekly', '2026-10-05', days, 25, policy)).toBe('2026-10-08');
  expect(nextDueDate('2026-10-08', 'weekly', '2026-10-06', days, 25, policy)).toBe('2026-10-09');
});

test('weekend-only skip stops at the end of known makeup days and never schedules guesses', () => {
  const skip = { restPolicy: 'skip' } as const;
  expect(nextDueDate('2026-10-10', 'weekly', undefined, 1, 10, skip)).toBe('2027-01-31');
  expect(nextDueDate('2027-10-09', 'weekly', undefined, 65, 9, skip)).toBeNull();
});

test('an invalid calendar update cannot replace an installed calendar', () => {
  const data = { version: 1, holidays: [[101, 103, '元旦']], makeup: [108] };
  try {
    // 2028-01-08 is Saturday.
    expect(installWorkCalendar(2028, data)).toBe(true);
    expect(dayInfo('2028-01-03').working).toBe(false);
    expect(dayInfo('2028-01-08').makeup).toBe(true);
    expect(installWorkCalendar(2028, { ...data, version: 2, makeup: [101] })).toBe(false);
    expect(installWorkCalendar(2028, { ...data, version: 2, holidays: [[230, 301, '无效']] })).toBe(false);
    expect(installWorkCalendar(2028, { ...data, version: 0 })).toBe(false);
    expect(dayInfo('2028-01-03').holiday).toBe('元旦');
  } finally {
    delete WORK_CALENDARS[2028];
  }
});
