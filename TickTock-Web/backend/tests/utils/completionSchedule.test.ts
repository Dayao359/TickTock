import { completionLimits, completionPreview, dayInZone, nextDueDate } from '../../src/utils/taskSchedule';

test('the server uses the completion instant in the schedule zone rather than the sync date or prior due date', () => {
  const completed = dayInZone('2026-12-31T16:15:00.000Z', 'Asia/Shanghai');
  expect(completed).toBe('2027-01-01');
  expect(nextDueDate('2027-01-30', 'completion', completed)).toBe('2027-01-08');
  expect(nextDueDate('2026-12-23', 'completion', completed)).toBe('2027-01-08');
  expect(dayInZone('2026-12-31T16:15:00.000Z', 'America/New_York')).toBe('2026-12-31');
  expect(completionLimits).toEqual({ day: 365, week: 52, month: 24, year: 10 });
});

test('completion applies all four holiday rules to the same interval and prevents backward movement', () => {
  const options = { repeatUnit: 'week', repeatInterval: 1 } as const;
  const schedule = (restPolicy: 'previous' | 'next' | 'none' | 'skip') =>
    nextDueDate('2026-12-15', 'completion', '2026-12-25', 0, 15, { ...options, restPolicy });
  expect(schedule('none')).toBe('2027-01-01');
  expect(schedule('previous')).toBe('2026-12-31');
  expect(schedule('next')).toBe('2027-01-04');
  expect(schedule('skip')).toBe('2027-01-08');
  expect(completionPreview('2027-02-04', { restPolicy: 'previous', repeatInterval: 1 }))
    .toEqual({ nominal: '2027-02-05', actual: '2027-02-14', skipped: 0 });
});

test('skipping uses the original completion anchor and ends if there are no matching makeup days', () => {
  const skip = { restPolicy: 'skip' } as const;
  expect(completionPreview('2026-02-09', skip))
    .toEqual({ nominal: '2026-02-16', actual: '2026-03-02', skipped: 2 });
  expect(completionPreview('2027-01-31', { ...skip, repeatUnit: 'month', repeatInterval: 1 }))
    .toEqual({ nominal: '2027-02-28', actual: '2027-03-31', skipped: 1 });
  expect(completionPreview('2024-02-29', { repeatUnit: 'year', repeatInterval: 1 }).actual).toBe('2025-02-28');
  expect(nextDueDate('2026-10-03', 'completion', undefined, 0, 3, skip)).toBe('2026-10-10');
  expect(nextDueDate('2027-10-09', 'completion', undefined, 0, 9, skip)).toBeNull();
});
