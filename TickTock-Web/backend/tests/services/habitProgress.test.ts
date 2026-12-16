import { calendarDay, habitProgress } from '../../src/services/habitProgress';

const goal = { countMode: 'daily', dayMode: 'streak', targetCount: 2, targetDays: 2 };
const entries = (...dates: string[]) => dates.map((day) => ({ day }));
const a = '2026-11-26', b = '2026-11-27', c = '2026-11-28', d = '2026-11-29';

test('daily streak counts only full days and gives the current day time to finish', () => {
  expect(habitProgress(goal, entries(a, a, b), b)).toMatchObject({ days: 1, todayCount: 1, eligible: false });
  expect(habitProgress(goal, entries(a, a, b, b), b).eligible).toBe(true);
  expect(habitProgress(goal, entries(a, a, b), c).days).toBe(0);
});
test('daily cumulative retains completed days across a gap', () => {
  const g = { ...goal, dayMode: 'cumulative' };
  expect(habitProgress(g, entries(a, a, b, d, d), d)).toMatchObject({ days: 2, eligible: true });
});
test.each(['streak', 'cumulative'])('total count still requires distinct days (%s)', dayMode => {
  const g = { ...goal, countMode: 'total', dayMode, targetCount: 4 };
  expect(habitProgress(g, entries(a, a, a, a), a).eligible).toBe(false);
  expect(habitProgress(g, entries(a, a, a, b), b).eligible).toBe(true);
  expect(habitProgress(g, entries(a, b), b).eligible).toBe(false);
  expect(habitProgress(g, entries(a, a, a, d), d).eligible).toBe(dayMode === 'cumulative');
});
test('day buckets use the card timezone at midnight and during a DST change', () => {
  expect(calendarDay(new Date('2026-11-29T16:00:00Z'), 'Asia/Hong_Kong')).toBe('2026-11-30');
  expect(calendarDay(new Date('2026-11-29T15:59:59Z'), 'Asia/Hong_Kong')).toBe('2026-11-29');
  expect(habitProgress(goal, entries('2026-03-07','2026-03-07','2026-03-08','2026-03-08'), '2026-03-08').eligible).toBe(true);
});

test('weekly goals count distinct local dates Monday through Sunday, preserving completed weeks', () => {
  const weekly = { countMode: 'weekly', dayMode: 'cumulative', targetCount: 2, targetDays: 2 };
  const dates = entries('2026-12-06', '2026-12-06', '2026-12-07', '2026-12-13', '2026-12-14');
  const progress = habitProgress(weekly, dates, '2026-12-14');
  expect(progress.qualifiedWeeks).toBe(1);
  expect(progress.eligible).toBe(false);
  expect(progress.week?.map(d => d.day)).toEqual([
    '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20',
  ]);
  expect(progress.week?.filter(d => d.checked)).toEqual([{ day: '2026-12-14', checked: true }]);
  expect(progress.history.find(d => d.day === '2026-12-06')?.count).toBe(2);
  const next = [...dates, { day: '2026-12-16' }];
  expect(habitProgress(weekly, next, '2026-12-16').eligible).toBe(true);
  expect(habitProgress({ ...weekly, targetDays: 0 }, next, '2026-12-16').eligible).toBe(false);
});
