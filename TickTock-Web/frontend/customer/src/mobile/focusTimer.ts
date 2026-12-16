import { accountKey } from '../../../endpoints';
import { z } from 'zod/v3';
import { schemas, timerSchema, uuid, type Backup } from './local/model';
import { changeArchive, readArchive, saveRecord } from './local/storage';
import type { WorkspaceClient } from './workspace';

type Timer = NonNullable<Backup['timer']>;
type Command = 'start' | 'pause' | 'finish' | 'stop';
type Session = z.infer<(typeof schemas)['focus-sessions']>;
type Transition = { timer: Timer | null; session?: Session };

export function secondsLeft(timer: Timer) {
  if (timer.status === 'paused') return timer.left;
  return Math.min(timer.duration, Math.max(0, Math.ceil((timer.end - Date.now()) / 1000)));
}

function advance(timer: Timer | null, cmd: Command, duration: number, taskId: string | null, expected: Timer | null): Transition {
  // A gesture from an older tab must never control a newer timer.
  if (timer?.id !== expected?.id || timer?.status !== expected?.status) return { timer };
  const now = Date.now();
  if (!timer) {
    if (cmd !== 'start') return { timer: null };
    return {
      timer: {
        id: crypto.randomUUID(), status: 'running', duration, left: duration,
        end: now + duration * 1000, startedAt: new Date(now).toISOString(), taskId,
      },
    };
  }
  const left = secondsLeft(timer);
  if (!left || cmd === 'stop') {
    const elapsed = timer.duration - left;
    const session = !left || elapsed >= 60
      ? { duration: elapsed, startedAt: timer.startedAt, taskId: timer.taskId, completed: left === 0 }
      : undefined;
    return { timer: null, session };
  }
  if (cmd === 'pause' && timer.status === 'running') return { timer: { ...timer, status: 'paused', left } };
  if (cmd === 'start' && timer.status === 'paused')
    return { timer: { ...timer, status: 'running', end: now + left * 1000 } };
  return { timer };
}

// Account task IDs include CUIDs and imported identifiers. Only portable archives require UUIDs.
const accountTaskId = z.string().min(1).nullable();
const accountTimer = timerSchema.extend({ taskId: accountTaskId });
const accountSchema = z.object({
  timer: accountTimer.nullable(),
  pending: z.array(schemas['focus-sessions'].extend({ id: uuid, taskId: accountTaskId })),
});
type AccountClock = z.infer<typeof accountSchema>;

export function timerRepository(profile: string | undefined, identity: string, client: WorkspaceClient) {
  const key = 'ticktock-focus/' + (profile || accountKey(identity));
  function read(): AccountClock {
    const raw = localStorage.getItem(key);
    if (!raw) return { timer: null, pending: [] };
    const value = JSON.parse(raw);
    // Earlier Web versions stored the active timer directly.
    if (value?.id) return { timer: accountTimer.parse(value), pending: [] };
    return accountSchema.parse(value);
  }

  async function changeAccount<T>(change: (state: AccountClock) => T): Promise<T> {
    const update = () => {
      const state = read();
      const result = change(state);
      if (state.pending.length) localStorage.setItem(key, JSON.stringify(state));
      else if (state.timer) localStorage.setItem(key, JSON.stringify(state.timer));
      else localStorage.removeItem(key);
      return result;
    };
    return navigator.locks ? navigator.locks.request(key, update) : update();
  }

  let uploading = false;
  async function upload(isCurrent: () => boolean, onSaved: () => void) {
    if (profile || uploading || navigator.onLine === false) return;
    uploading = true;
    try {
      let next = read().pending[0];
      while (next && isCurrent()) {
        const { id, ...record } = next;
        const result = await client.put('/focus-sessions/' + id, { ...record, accountId: identity });
        if (!result.success) return;
        next = await changeAccount(state => {
          state.pending = state.pending.filter(item => item.id !== id);
          return state.pending[0];
        });
        if (isCurrent()) onSaved();
      }
    } finally {
      uploading = false;
    }
  }

  return {
    key,
    load: async () => (profile ? ((await readArchive(profile)).timer ?? null) : read().timer),
    upload,
    apply: async (cmd: Command, duration: number, taskId: string | null, expected: Timer | null) => {
      if (profile) {
        return changeArchive(profile, archive => {
          const old = archive.timer ?? null;
          const result = advance(old, cmd, duration, taskId, expected);
          if (old && result.session) saveRecord(archive, 'focus-sessions', old.id, result.session);
          archive.timer = result.timer;
          return result;
        });
      }
      // Commit timer and receipt together, then upload by stable ID without holding the lock.
      return changeAccount(state => {
        const result = advance(state.timer, cmd, duration, taskId, expected);
        if (state.timer && result.session) state.pending.push({ ...result.session, id: state.timer.id });
        state.timer = result.timer;
        return result;
      });
    },
  };
}
