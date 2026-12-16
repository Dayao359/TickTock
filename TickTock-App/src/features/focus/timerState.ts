import { randomUUID } from 'expo-crypto';
import type { z } from 'zod';
import type { timerSchema } from '@/features/local/model';

export type Timer = z.infer<typeof timerSchema>;
export type TimerAction = 'start' | 'pause' | 'stop' | 'finish';
export type FocusRecord = Pick<Timer, 'id' | 'startedAt' | 'taskId' | 'duration'> & { completed: boolean };

export function secondsLeft(timer: Timer, now = Date.now()) {
  if (timer.status === 'paused') return timer.left;
  return Math.min(timer.duration, Math.max(0, Math.ceil((timer.end - now) / 1000)));
}

export function transitionTimer(
  timer: Timer | null, action: TimerAction, duration: number, taskId: string | null, now = Date.now(),
): { timer: Timer | null; record?: FocusRecord } {
  if (!timer) {
    if (action !== 'start') return { timer: null };
    return { timer: {
      id: randomUUID(), status: 'running', duration, left: duration,
      end: now + duration * 1000, startedAt: new Date(now).toISOString(), taskId,
    } };
  }

  const left = secondsLeft(timer, now);
  if (left === 0 || action === 'stop') {
    const elapsed = timer.duration - left;
    return { timer: null, record: left === 0 || elapsed >= 60 ? {
      id: timer.id, taskId: timer.taskId, startedAt: timer.startedAt,
      duration: elapsed, completed: left === 0,
    } : undefined };
  }
  if (action === 'pause' && timer.status === 'running') {
    return { timer: { ...timer, status: 'paused', left } };
  }
  if (action === 'start' && timer.status === 'paused') {
    return { timer: { ...timer, status: 'running', end: now + left * 1000 } };
  }
  return { timer };
}
