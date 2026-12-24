import { completionPreview, dayInZone, nextDueDate, schedulePreview } from '../taskSchedule';

test('completion uses the actual local day, even if the due date is still in the future', () => {
  expect(nextDueDate('2026-12-07', 'completion', '2026-12-05')).toBe('2026-12-12');
  expect(nextDueDate('2026-12-07', 'completion', '2026-12-09')).toBe('2026-12-16');
  expect(nextDueDate('2026-12-07', 'completion')).toBe('2026-12-14');
  expect(nextDueDate('2026-12-07', 'completion', '2026-12-20', 62, 31, {
    repeatUnit: 'week', repeatInterval: 2, repeatMonth: 10,
  })).toBe('2027-01-03');
  expect(schedulePreview('2026-12-05', 'completion', 0, 5)).toEqual([
    { nominal: '2026-12-12', actual: '2026-12-12' },
  ]);
});

test('one month and one year clamp only the target day, preserving calendar boundaries', () => {
  const month = { repeatUnit: 'month', repeatInterval: 1 } as const;
  expect(completionPreview('2026-01-31', month).actual).toBe('2026-02-28');
  expect(completionPreview('2024-01-31', month).actual).toBe('2024-02-29');
  expect(completionPreview('2026-12-31', month).actual).toBe('2027-01-31');
  expect(completionPreview('2024-02-29', { repeatUnit: 'year', repeatInterval: 1 }).actual).toBe('2025-02-28');
  expect(completionPreview('2027-01-31', { ...month, restPolicy: 'skip' }))
    .toEqual({ nominal: '2027-02-28', actual: '2027-03-31', skipped: 1 });
});

test('post-completion adjustments cannot schedule a task on or before completion', () => {
  const previous = { repeatInterval: 1, restPolicy: 'previous' } as const;
  expect(completionPreview('2026-02-14', previous)).toEqual({
    nominal: '2026-02-15', actual: '2026-02-24', skipped: 0,
  });
  expect(completionPreview('2026-02-18', previous).actual).toBe('2026-02-24');
  expect(completionPreview('2026-02-13', { ...previous, repeatInterval: 3 }).actual).toBe('2026-02-14');
  expect(completionPreview('2027-01-30', previous).actual).toBe('2027-01-31');
});

test('skip checks exact interval multiples even when every nominal date is a weekend', () => {
  const skip = { restPolicy: 'skip' } as const;
  expect(completionPreview('2026-02-09', skip))
    .toEqual({ nominal: '2026-02-16', actual: '2026-03-02', skipped: 2 });
  expect(completionPreview('2026-09-12', { ...skip, repeatUnit: 'week', repeatInterval: 2 }))
    .toEqual({ nominal: '2026-09-26', actual: '2026-10-10', skipped: 1 });
  expect(completionPreview('2026-10-03', skip))
    .toEqual({ nominal: '2026-10-10', actual: '2026-10-10', skipped: 0 });
  expect(completionPreview('2027-10-09', skip).actual).toBeNull();
  expect(completionPreview('2026-02-14', { ...skip, repeatInterval: 2 }))
    .toEqual({ nominal: '2026-02-16', actual: '2026-02-24', skipped: 4 });
});

test('a persisted instant selects the task time zone, independently of device and daylight saving changes', () => {
  const instant = '2026-12-31T16:00:00.000Z';
  expect(dayInZone(instant, 'Asia/Shanghai')).toBe('2027-01-01');
  expect(dayInZone(instant, 'America/Los_Angeles')).toBe('2026-12-31');
  const base = dayInZone('2026-03-08T04:30:00Z', 'America/New_York');
  expect(base).toBe('2026-03-07');
  expect(completionPreview(base, { repeatInterval: 2 }).actual).toBe('2026-03-09');
  expect(dayInZone('invalid', 'Asia/Shanghai')).toBe('');
  expect(completionPreview('', {}).actual).toBeNull();
});
