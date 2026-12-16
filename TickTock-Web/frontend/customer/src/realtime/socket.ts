import { io } from 'socket.io-client';
import { endpoints } from '../../../endpoints';
import { activeSession } from '../api/client';
import type { Scope } from './workspace';

const known = new Set<Scope>(['tasks', 'groups', 'focus-sessions', 'habits', 'countdown-events', 'notifications', 'profile', 'all']);

export function observeWorkspace(identity: string, refresh: (changes: Set<Scope>) => Promise<void>, expired: () => void) {
  const session = activeSession();
  if (!session || session.generation !== identity) return;
  let token = session.token;
  let stopped = false;
  let connected = false;
  let recoveryAttempted = false;
  const started = Date.now();
  const socket = io(endpoints.socket, {
    autoConnect: false,
    transports: ['websocket'],
    auth: done => {
      const current = activeSession();
      done(current?.generation === identity ? { token: current.token } : {});
    },
  });
  let timer: number | undefined;
  let running = false;
  let next = 0;
  let pending = new Set<Scope>();
  function current() {
    if (stopped) return false;
    const state = activeSession();
    if (state?.generation !== identity) {
      stop();
      expired();
      return false;
    }
    if (state.token !== token) {
      token = state.token;
      socket.disconnect().connect();
    }
    return true;
  }
  // One coalesced batch, and at most one trailing batch while a request is in flight.
  function schedule() {
    if (stopped || timer !== undefined || running || document.hidden || !pending.size) return;
    timer = window.setTimeout(async () => {
      timer = undefined;
      if (!current() || document.hidden) return;
      running = true;
      const changes = pending;
      pending = new Set();
      next = Date.now() + (changes.has('all') || changes.size > 1 ? 6000 : 2500);
      try {
        await refresh(changes);
        if (changes.has('profile') && current() && !socket.active) socket.connect();
      }
      catch { /* A later change, reconnect or foreground event will retry. */ }
      finally { running = false; schedule(); }
    }, Math.max(350, next - Date.now()));
  }
  function enqueue(scope: Scope) {
    pending.add(scope);
    schedule();
  }
  function foreground() {
    if (document.hidden || !current()) return;
    if (!socket.active) socket.connect();
    enqueue('all');
  }
  socket.on('connect', () => {
    if (connected || Date.now() - started > 1000) enqueue('all');
    connected = true;
    recoveryAttempted = false;
  });
  socket.on('disconnect', reason => {
    if (reason === 'io server disconnect') enqueue('profile');
  });
  socket.on('connect_error', error => {
    if (error.message === 'UNAUTHORIZED' && !recoveryAttempted) {
      recoveryAttempted = true;
      enqueue('profile'); // Trigger the normal HTTP token refresh once before waiting for foreground.
    }
  });
  socket.on('workspace:changed', (change?: { scope?: Scope }) =>
    enqueue(change?.scope && known.has(change.scope) ? change.scope : 'all'));
  socket.on('notification:new', () => enqueue('notifications'));
  socket.on('announcement:published', () => enqueue('notifications'));
  window.addEventListener('focus', foreground);
  window.addEventListener('pageshow', foreground);
  window.addEventListener('online', foreground);
  window.addEventListener('storage', current);
  window.addEventListener('ticktock:access-changed', current);
  document.addEventListener('visibilitychange', foreground);
  socket.connect();
  function stop() {
    stopped = true;
    window.clearTimeout(timer);
    socket.removeAllListeners();
    socket.disconnect();
    window.removeEventListener('focus', foreground);
    window.removeEventListener('pageshow', foreground);
    window.removeEventListener('online', foreground);
    window.removeEventListener('storage', current);
    window.removeEventListener('ticktock:access-changed', current);
    document.removeEventListener('visibilitychange', foreground);
  }
  return stop;
}
