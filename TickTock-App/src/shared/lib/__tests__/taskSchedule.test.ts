import { dayBit, nextDueDate, reminderAt, shiftReminder } from '../taskSchedule';

test('overdue series jump to the next selected weekday and early completion respects the scheduled date', () => {
  const mask = dayBit('2026-12-09') | dayBit('2026-12-11');
  expect(nextDueDate('2026-11-04','weekly','2026-12-09',mask)).toBe('2026-12-11');
  expect(nextDueDate('2026-12-11','weekly','2026-12-09',mask)).toBe('2026-12-16');
  expect(nextDueDate('2026-11-06','weekly','2026-12-09')).toBe('2026-12-11');
  expect(nextDueDate('2026-12-01','weekday','2026-12-11')).toBe('2026-12-14');
  expect(nextDueDate('2026-12-01','daily','2026-12-11')).toBe('2026-12-12');
});

test('month-end and leap-year series retain their original day', () => {
  expect(nextDueDate('2026-02-28','monthly','2026-03-30',0,31)).toBe('2026-03-31');
  expect(nextDueDate('2024-02-29','yearly','2026-12-11',0,29)).toBe('2027-02-28');
});

test('reminders keep their local wall time and advance-day offset across time-zone boundaries and DST', () => {
  const early = reminderAt('2026-12-11T00:15:00','Asia/Shanghai');
  expect(early).toBe('2026-12-10T16:15:00.000Z');
  expect(shiftReminder(early,'2026-12-12','2026-12-19','Asia/Shanghai')).toBe('2026-12-17T16:15:00.000Z');
  expect(shiftReminder('2026-03-06T21:00:00Z','2026-03-06','2026-03-13','America/New_York')).toBe('2026-03-13T20:00:00.000Z');
});
