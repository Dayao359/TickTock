import { randomUUID } from 'expo-crypto';
import type { z } from 'zod';
import type { timerSchema } from '@/features/local/model';

import type { Preferences } from './focusModes';
export type Timer = z.infer<typeof timerSchema>;

export type TimerAction = 'start' | 'pause' | 'stop' | 'finish' | 'skip' | 'switch';
export type FocusRecord = Pick<Timer, 'id' | 'startedAt' | 'taskId' | 'duration'> & { completed: boolean };

export function elapsedMillis(timer: Timer, now = Date.now()) {
  if (timer.status === 'ready') return 0;
  if (timer.status === 'paused') return timer.elapsedMs ?? (timer.duration - timer.left) * 1000;
  if (timer.mode === 'stopwatch') return (timer.elapsedMs ?? 0) + Math.max(0, now - (timer.resumedAt ?? now));
  const target = timer.duration * 1000;
  return Math.min(target, Math.max(0, target + now - timer.end));
}

export function secondsLeft(timer: Timer, now = Date.now()) {
  const elapsed = Math.floor(elapsedMillis(timer, now) / 1000);
  return timer.mode === 'stopwatch' ? elapsed : timer.duration - elapsed;
}

export function expired(timer: Timer, now = Date.now()) {
  return timer.status === 'running' && timer.mode !== 'stopwatch' && timer.end <= now;
}

export function transitionTimer(
  timer: Timer | null, action: TimerAction, duration: number, taskId: string | null, now = Date.now(),
  options?: Preferences,
): { timer: Timer | null; record?: FocusRecord } {
  if (!timer || (timer.status === 'ready' && action === 'start')) {
    if (action !== 'start') return { timer: null };
    const mode = timer?.mode ?? options?.mode ?? 'countdown';
    const cycle = timer?.cycle ?? (mode === 'pomodoro' && options ? {
      work: options.work, short: options.short, long: options.long, rounds: options.rounds, round: 1, rest: false,
    } : undefined);
    const target = timer?.duration ?? (cycle ? cycle.work * 60 : mode === 'stopwatch' ? 0 : duration);
    return { timer: {
      id: timer?.id ?? randomUUID(), mode, cycle, status: 'running', duration: target, left: target,
      ...(mode === 'stopwatch' ? { end: 0, resumedAt: now } : { end: now + target * 1000 }), startedAt: new Date(now).toISOString(), taskId,
    } };
  }

  const cycle = timer.cycle;
  const finished = expired(timer, now);
  const elapsed = Math.floor(elapsedMillis(timer, now) / 1000);
  if (finished || action === 'stop' || action === 'switch' || (action === 'skip' && cycle?.rest)) {
    const record = !cycle?.rest && (finished || elapsed >= 60) ? {
      id: timer.id, taskId: timer.taskId, startedAt: timer.startedAt,
      duration: elapsed, completed: finished || timer.mode === 'stopwatch',
    } : undefined;
    if (!cycle || action === 'switch') return { timer: null, record };
    // Persist the next phase with the receipt. Waiting for Start never consumes time.
    const rest = !cycle.rest && finished;
    const round = cycle.rest ? cycle.round % cycle.rounds + 1 : cycle.round;
    const next = 60 * (rest ? (round === cycle.rounds ? cycle.long : cycle.short) : cycle.work);
    return { timer: {
      id: randomUUID(), status: 'ready', mode: 'pomodoro', cycle: { ...cycle, round, rest },
      startedAt: new Date(now).toISOString(), duration: next, left: next, end: 0, taskId: timer.taskId,
    }, record };
  }
  if (action === 'pause' && timer.status === 'running') {
    return { timer: { ...timer, status: 'paused', left: timer.mode === 'stopwatch' ? 0 : secondsLeft(timer, now), elapsedMs: elapsedMillis(timer, now) } };
  }
  if (action === 'start' && timer.status === 'paused') {
    if (timer.mode === 'stopwatch') return { timer: { ...timer, status: 'running', resumedAt: now } };
    return { timer: { ...timer, status: 'running', end: now + timer.duration * 1000 - elapsedMillis(timer, now) } };
  }
  return { timer };
}
