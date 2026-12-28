import type { Preferences } from './focusModes';
import { Platform } from 'react-native';
import { scopedAccount } from '@/shared/config/server';
import { focusApi } from './api/focusApi';
import { focusHistoryChanged } from './taskFocus';
import { transitionTimer, type FocusRecord, type Timer, type TimerAction } from './timerState';

interface AccountState {
  timer: Timer | null;
  pending: FocusRecord[];
}

function storage() {
  if (Platform.OS === 'web') return window.localStorage;
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).default;
}

const key = (account: string) => 'focus.timer.' + account;

async function readState(account: string): Promise<AccountState> {
  const raw = await storage().getItem(key(account));
  return raw ? JSON.parse(raw) : { timer: null, pending: [] };
}

// A single persisted write moves a finished timer to its account's upload queue.
// Serialize acknowledgements with timer changes so an upload cannot overwrite a new timer.
let writes = Promise.resolve();
function update<T>(account: string, change: (state: AccountState) => T): Promise<T> {
  const result = writes.then(async () => {
    const state = await readState(account);
    const value = change(state);
    const store = storage();
    if (state.timer || state.pending.length) await store.setItem(key(account), JSON.stringify(state));
    else await store.removeItem(key(account));
    return value;
  });
  writes = result.then(() => undefined, () => undefined);
  return result;
}

export async function readAccountTimer(account: string) {
  const scoped = scopedAccount(account);
  await writes;
  return (await readState(scoped)).timer;
}

// The server can't see a running timer or a session still waiting to upload.
export async function hasLocalAccountFocus(account: string, taskId: string) {
  const scoped = scopedAccount(account);
  await writes;
  const { timer, pending } = await readState(scoped);
  return timer?.taskId === taskId || pending.some(record => record.taskId === taskId);
}

export function changeAccountTimer(account: string, action: TimerAction, duration: number, taskId: string | null, options?: Preferences) {
  return update(scopedAccount(account), state => {
    const { timer, record } = transitionTimer(state.timer, action, duration, taskId, Date.now(), options);
    state.timer = timer;
    if (record) state.pending.push(record);
    return timer;
  });
}

const uploading = new Map<string, Promise<void>>();
export function uploadFocusRecords(account: string, active: () => boolean): Promise<void> {
  const scoped = scopedAccount(account);
  const current = uploading.get(scoped);
  if (current) return current;
  const upload = async () => {
    while (active()) {
      await writes;
      const [record] = (await readState(scoped)).pending;
      if (!record || !active() || scoped !== scopedAccount(account)) return;
      const { id, ...data } = record;
      const response = await focusApi.save(id, { ...data, accountId: account });
      if (!response.success) throw Error('Could not save focus session');
      await update(scoped, state => {
        state.pending = state.pending.filter(item => item.id !== id);
      });
      if (active()) focusHistoryChanged();
    }
  };
  const job = upload().finally(() => uploading.delete(scoped));
  uploading.set(scoped, job);
  return job;
}
