import { defaults, preferences } from './focusModes';
import { expired, secondsLeft, transitionTimer, type Timer } from './timerState';

jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual('crypto').randomUUID() }));

const start = Date.parse('2026-12-20T08:00:00Z');
const task = 'cc7137c5-4407-4ae3-a8eb-106245367997';

it('keeps elapsed fractions through pauses and never expires a stopwatch', () => {
  const first = transitionTimer(null, 'start', 0, task, start, { ...defaults, mode: 'stopwatch' }).timer!;
  expect(secondsLeft(first, start)).toBe(0);
  expect(expired(first, start + 86400000)).toBe(false);
  expect(secondsLeft(first, start + 3601000)).toBe(3601);
  const paused = transitionTimer(first, 'pause', 0, null, start + 32750).timer!;
  expect(secondsLeft(paused, start + 100000)).toBe(32);
  const resumed = transitionTimer(paused, 'start', 0, null, start + 100000).timer!;
  expect(transitionTimer(resumed, 'stop', 0, null, start + 127249).record).toBeUndefined();
  expect(transitionTimer(resumed, 'switch', 0, null, start + 127250)).toMatchObject({
    timer: null, record: { id: first.id, completed: true, duration: 60, taskId: task },
  });
});

it('cycles short and long rests without recording waiting, skipped or completed breaks', () => {
  const options = { ...defaults, rounds: 2, work: 1, short: 2, long: 6 };
  let timer: Timer | null = null;
  const ids = new Set<string>();
  for (let i = 0; i < 3; i++) {
    const now = start + i * 86400000;
    const work: Timer = transitionTimer(timer, 'start', 60, task, now, options).timer!;
    expect(work.cycle).toMatchObject({ round: i % 2 + 1, rest: false });
    const result = transitionTimer(work, 'finish', 60, task, now + 76000);
    ids.add(result.record!.id);
    expect(result.record).toMatchObject({ taskId: task, duration: 60, completed: true, startedAt: new Date(now).toISOString() });
    const ready = result.timer!;
    expect(ready).toMatchObject({ status: 'ready', duration: i === 1 ? 360 : 120, cycle: { rest: true } });
    expect(expired(ready, now + 8000000)).toBe(false);
    expect(transitionTimer(ready, 'finish', 60, task, now + 8000000).record).toBeUndefined();
    const rest = transitionTimer(ready, 'start', 0, task, now + 8000000).timer!;
    const next = transitionTimer(rest, i === 1 ? 'finish' : 'skip', 0, task, now + (i === 1 ? 8400000 : 8070000));
    expect(next.record).toBeUndefined();
    timer = next.timer;
    expect(timer).toMatchObject({ status: 'ready', duration: 60, taskId: task, cycle: { rest: false } });
  }
  expect(ids.size).toBe(3);
});

it('counts a short natural countdown and distinguishes an early switch at exactly one minute', () => {
  const timer = transitionTimer(null, 'start', 5, null, start).timer!;
  expect(transitionTimer(timer, 'finish', 5, null, start + 9999).record).toMatchObject({ completed: true, duration: 5 });
  const work = transitionTimer(null, 'start', 1500, task, start, defaults).timer!;
  expect(transitionTimer(work, 'switch', 0, null, start + 59999)).toEqual({ timer: null, record: undefined });
  expect(transitionTimer(work, 'switch', 0, null, start + 60000)).toMatchObject({
    timer: null, record: { completed: false, duration: 60, taskId: task },
  });
});

it('does not accept invalid intervals or unsafe settings from storage', () => {
  expect(preferences('invalid')).toEqual(defaults);
  expect(preferences(JSON.stringify({ work: 0, rounds: 13, short: 1.5, countdown: 18001, mode: 'other' }))).toEqual(defaults);
});
