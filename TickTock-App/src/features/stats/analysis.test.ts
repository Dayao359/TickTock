import {
  analyze,
  insight,
  interval,
  month,
  ordinal,
  stamp,
  weekday,
  type WorkTask,
} from './analysis';
import type { HabitCard } from '@/features/countdown/habits';
const today = ordinal('2026-12-25');
const custom = { from: today - 42, to: today - 21 };
function card(days: number[], changes: Partial<HabitCard> = {}): HabitCard {
  return {
    id: 'a',
    icon: 'book-outline',
    color: '#34756B',
    name: 'read',
    timeZone: 'UTC',
    today: stamp(today),
    countMode: 'daily',
    targetCount: 2,
    targetDays: 50,
    dayMode: 'streak',
    reward: '',
    claimedAt: null,
    completedAt: null,
    lastEntryId: null,
    todayCount: 0,
    totalCount: 0,
    days: 0,
    history: days.map((i) => ({ day: stamp(today + i), count: 2 })),
    ...changes,
  };
}
test('presets include today and handle week, month, leap day, year and custom boundaries', () => {
  expect(interval('week', today, custom)).toEqual({ from: today - 4, to: today });
  expect(interval('today', today, custom)).toEqual({ from: today, to: today });
  expect(interval('month', today, custom).from).toBe(ordinal('2026-12-01'));
  expect(interval('custom', today, custom)).toEqual(custom);
  expect(stamp(interval('week', ordinal('2027-01-03'), custom).from)).toBe('2026-12-28');
  expect(stamp(month(ordinal('2024-02-01'), 1) - 1)).toBe('2024-02-29');
  expect(weekday(today)).toBe(4);
});
test('partial today does not break yesterday’s streak or go into strength', () => {
  const c = card([-7, -6, -5, -2, -1, 0]);
  c.history[5].count = 1;
  const h = insight(c);
  expect(h).toMatchObject({
    current: 2,
    longest: 3,
    total: 5,
    recent: 5,
    samples: 7,
    strength: 71,
  });
  expect(h.within({ from: today - 1, to: today })).toEqual({
    eligible: 2,
    hits: 1,
    entries: 3,
    percent: 50,
  });
  expect(h.byDay[4]).toEqual({ hits: 1, n: 1 });
  expect(h.byMonth[5]).toMatchObject({ hits: 5, n: 7 });
  c.history[5].count = 2;
  expect(insight(c)).toMatchObject({ current: 3, total: 6, strength: 71 });
});
test('no history is not a made-up annual failure streak', () => {
  const h = insight(card([]));
  expect(h.strength).toBeNull();
  expect(h.within(custom).percent).toBeNull();
  expect(h.byMonth).toHaveLength(6);
});
test('daily and cumulative goals use distinct thresholds and 28 closed days', () => {
  expect(insight(card([-60, -28, -27, -1])).strength).toBe(11);
  expect(insight(card([-60, -28, -27, -1], { countMode: 'total', targetCount: 50 }))).toMatchObject(
    { total: 4, current: 1, samples: 28 },
  );
});
test('weekly goals use different dates, not number of check-ins, capped at 8 full weeks', () => {
  const h = insight(card([-79, -11, -9, -4, -3, 0], { countMode: 'weekly', targetCount: 2 }));
  expect(h).toMatchObject({ current: 2, weekCount: 3, total: 2, samples: 8, recent: 1 });
    expect(h.within({ from: today - 4, to: today - 4 }).hits).toBe(0);
  expect(h.within({ from: today - 4, to: today })).toMatchObject({
    eligible: 1,
    hits: 1,
    entries: 6,
  });
  expect(insight(card([-4], { countMode: 'weekly' })).total).toBe(0);
});
test('completed cards keep their streak in the goal time zone and stop accruing missed days', () => {
  const h = insight(
    card([-10, -9], { completedAt: '2026-12-15T18:00:00Z', timeZone: 'Asia/Shanghai' }),
  );
  expect(h).toMatchObject({ current: 2, longest: 2, total: 2, end: today - 9 });
  expect(h.within({ from: today - 5, to: today }).eligible).toBe(0);
});
const task: WorkTask = {
  id: 'a',
  date: '2026-12-02',
  createdAt: '2026-11-30T08:30:00',
  title: 'read',
  completedAt: '2026-12-25T12:25:00',
  completed: true,
  groupId: 'list',
  priority: 'high',
  deleted: false,
};
test('real completion timestamps override due dates, deleted tasks are excluded, focus seconds are summed before rounding', () => {
  const sessions = [
    { startedAt: '2026-12-25T23:59:00', duration: 46, taskId: 'a' },
    { startedAt: '2026-12-25T11:00:00', duration: 28, taskId: 'a' },
    { startedAt: '2026-12-24T23:59:59', duration: 1000, taskId: null },
  ];
  const r = analyze(
    [task, { ...task, deleted: true }, { ...task, completed: false, date: stamp(today) }],
    sessions,
    { from: today, to: today },
  );
  expect(r).toMatchObject({ done: 1, todo: 1, seconds: 74, count: 2, completion: 50 });
  expect(r.effort.get('a')).toBe(74);
  expect(r.buckets[2].done).toBe(1);
  expect(r.buckets[5].seconds).toBe(46);
  expect(r.priority.high).toBe(2);
});
test('custom ranges include both endpoints, preserve totals across buckets, never fabricate an hour', () => {
  const result = analyze([task, { ...task, completedAt: null }], [], {
    from: ordinal(task.date),
    to: today,
  });
  expect(result.buckets).toHaveLength(6);
  expect(result.buckets[0].done).toBe(1);
  expect(result.buckets[5].done).toBe(1);
  expect(
    analyze([{ ...task, completedAt: null, date: stamp(today) }], [], { from: today, to: today })
      .unknownTime,
  ).toBe(1);
});
