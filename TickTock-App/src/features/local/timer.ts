import type { Preferences } from '@/features/focus/focusModes';
import { timerSchema } from './model';
import { database, write, put } from './database';
import { transitionTimer, type TimerAction } from '@/features/focus/timerState';

export { secondsLeft, type Timer } from '@/features/focus/timerState';

export async function readTimer(profile: string) {
  const row = await (await database()).getFirstAsync<{ state: string }>(
    'SELECT state FROM timer WHERE profile=?', profile,
  );
  return row ? timerSchema.parse(JSON.parse(row.state)) : null;
}

export function changeTimer(profile: string, action: TimerAction, duration: number, taskId: string | null, options?: Preferences) {
  return write(async (db) => {
    const row = await db.getFirstAsync<{ state: string }>('SELECT state FROM timer WHERE profile=?', profile);
    const previous = row ? timerSchema.parse(JSON.parse(row.state)) : null;
    const { timer, record } = transitionTimer(previous, action, duration, taskId, Date.now(), options);
    if (timer === previous) return timer;
    if (record) {
      const { id, ...data } = record;
      await put(db, profile, 'focus-sessions', id, data);
    }
    if (timer) {
      await db.runAsync(
        'INSERT INTO timer VALUES(?,?) ON CONFLICT(profile) DO UPDATE SET state=excluded.state',
        profile, JSON.stringify(timer),
      );
    } else {
      await db.runAsync('DELETE FROM timer WHERE profile=?', profile);
    }
    return timer;
  });
}
