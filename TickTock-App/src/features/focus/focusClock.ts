import { useEffect } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { create } from 'zustand';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { changeTimer, readTimer } from '@/features/local/timer';
import { showToast } from '@/shared/components/ui/Toast';
import { t as tr } from '@/shared/i18n';
import { changeAccountTimer, readAccountTimer, uploadFocusRecords } from './accountTimer';
import { syncFocusAlarm, prepareAlarm } from './focusAlarm';
import { secondsLeft, type Timer, type TimerAction } from './timerState';
import { focusHistoryChanged } from './taskFocus';

type Owner = { mode: 'local' | 'account'; id: string };
interface ClockState {
  owner: Owner | null;
  ready: boolean;
  timer: Timer | null;
  completed: boolean;
}
export const useFocusClock = create<ClockState>(() => ({ owner: null, ready: false, timer: null, completed: false }));

function ownsClock(owner: Owner) {
  const auth = useAuthStore.getState();
  return useFocusClock.getState().owner === owner && (owner.mode === 'local'
    ? auth.localId === owner.id : auth.isAuthenticated && !auth.localId && auth.user?.id === owner.id);
}

let operations = Promise.resolve();
function enqueue(job: () => Promise<void>) {
  const result = operations.then(job);
  operations = result.catch(() => undefined);
  return result;
}

function retryUploads(owner: Owner) {
  if (owner.mode === 'account' && ownsClock(owner)) {
    // Keep the local receipt for the next foreground/network event on failure.
    void uploadFocusRecords(owner.id, () => ownsClock(owner)).catch(() => undefined);
  }
}

async function change(owner: Owner, action: TimerAction, duration: number, taskId: string | null) {
  if (owner.mode === 'account') return changeAccountTimer(owner.id, action, duration, taskId);
  const timer = await changeTimer(owner.id, action, duration, taskId);
  if (!timer && ownsClock(owner)) focusHistoryChanged();
  return timer;
}

async function publish(owner: Owner, timer: Timer | null, dismiss = false, completed?: boolean) {
  if (!ownsClock(owner)) return;
  useFocusClock.setState(state => ({
    timer, ready: true, completed: owner.mode === 'account' && !timer && (completed ?? state.completed),
  }));
  const alarm = timer?.status === 'running' ? {
    id: timer.id, end: timer.end,
    title: useWorkspaceStore.getState().tasks.find(task => task.id === timer.taskId)?.title,
  } : null;
  await syncFocusAlarm(alarm, { dismiss });
}

function restore(owner: Owner) {
  return enqueue(async () => {
    if (!ownsClock(owner)) return;
    let timer = await (owner.mode === 'local' ? readTimer(owner.id) : readAccountTimer(owner.id));
    const expired = timer?.status === 'running' && secondsLeft(timer) === 0;
    if (timer && expired) {
      timer = await change(owner, 'finish', timer.duration, timer.taskId);
    }
    await publish(owner, timer, false, expired || undefined);
    retryUploads(owner);
  }).catch(() => {
    if (ownsClock(owner)) showToast(tr('无法恢复计时，请重新打开页面'), 'error');
  });
}

export async function controlFocusClock(
  action: 'start' | 'pause' | 'stop', duration: number, taskId: string | null,
) {
  const { owner, ready, timer: original } = useFocusClock.getState();
  if (!owner || !ready || !ownsClock(owner)) return;
  try {
    if (action === 'start') await prepareAlarm('focus');
    await enqueue(async () => {
      if (!ownsClock(owner)) return;
      const current = useFocusClock.getState().timer;
      // Discard a delayed tap if a previous action or natural expiry already changed this session.
      if (current?.id !== original?.id || current?.status !== original?.status) return;
      const timer = await change(owner, action, duration, taskId);
      const expired = action !== 'stop' && !!current && !timer && secondsLeft(current) === 0;
      await publish(owner, timer, action === 'pause' || action === 'stop', expired);
      retryUploads(owner);
    });
  } catch {
    if (ownsClock(owner)) showToast(tr('计时状态未保存，请重试'), 'error');
  }
}

// The root owns the deadline, alarm, and completion independently of the rendered page or card.
export function useFocusClockLifecycle() {
  const loading = useAuthStore(s => s.loading);
  const local = useAuthStore(s => s.privacyAccepted ? s.localId : null);
  const account = useAuthStore(s => s.privacyAccepted && s.isAuthenticated ? s.user?.id : null);
  const timer = useFocusClock(s => s.timer);
  const owner = useFocusClock(s => s.owner);

  useEffect(() => {
    if (loading) return;
    const previous = useFocusClock.getState().owner;
    const next: Owner | null = local ? { id: local, mode: 'local' }
      : account ? { id: account, mode: 'account' } : null;
    if (previous && previous.id === next?.id && previous.mode === next.mode) return;
    useFocusClock.setState({ owner: next, ready: false, timer: null, completed: false });
    if (previous) void enqueue(() => syncFocusAlarm(null, { dismiss: true })).catch(() => undefined);
    if (next) void restore(next);
  }, [account, loading, local]);

  useEffect(() => {
    if (!owner) return;
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') void restore(owner);
    });
    const unsubscribe = NetInfo.addEventListener(state => {
      if (state.isConnected && state.isInternetReachable !== false) retryUploads(owner);
    });
    return () => { foreground.remove(); unsubscribe(); };
  }, [owner]);

  useEffect(() => {
    if (!owner || timer?.status !== 'running') return;
    const timeout = setTimeout(() => { void restore(owner); }, Math.max(0, timer.end - Date.now()));
    return () => clearTimeout(timeout);
  }, [owner, timer]);
}
