import { useEffect } from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';
import { activeServer } from '@/shared/config/server';
import { t as tr } from '@/shared/i18n';
import { getAccessToken } from '@/shared/lib/storage';
import { authApi } from '@/features/auth/api/authApi';
import { refreshCountdowns } from '@/features/countdown/countdownEvents';
import { localProfileId, workspaceGeneration } from '@/features/local/context';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { bindRefresh, changeScope, refreshScreens, writing, type ChangeScope } from '@/state/workspace/live';
import { showToast } from '@/shared/components/ui/Toast';

function remoteAccount(state: ReturnType<typeof useAuthStore.getState>) {
  return state.privacyAccepted && state.isAuthenticated && !state.loading && !state.localId && !state.syncPending
    ? state.user?.id || state.user?.email
    : undefined;
}

export function useSocket() {
  const account = useAuthStore(remoteAccount);
  const reloadData = useWorkspaceStore(s => s.reloadData);

  useEffect(() => {
    if (!account || localProfileId) return;
    const epoch = workspaceGeneration;
    const server = activeServer();
    let stopped = false;
    let foreground = AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
    const current = () => !stopped && epoch === workspaceGeneration && server === activeServer() && !localProfileId
      && remoteAccount(useAuthStore.getState()) === account;

    const pending = new Set<ChangeScope>();
    let running = false;
    let nextRead = 0;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let reconnectDelay = 3000;

    async function profile() {
      const previous = useAuthStore.getState().user;
      const result = await authApi.getMe(true);
      if (!current() || previous !== useAuthStore.getState().user || !result.success) return;
      const user = result.data.user;
      if ((user.id || user.email) === account && JSON.stringify(user) !== JSON.stringify(previous)) {
        useAuthStore.setState({ user });
      }
    }

    function schedule() {
      if (!current() || !foreground || running || timer || !pending.size) return;
      timer = setTimeout(() => {
        timer = undefined;
        void flush();
      }, Math.max(350, nextRead - Date.now()));
    }
    function request(scope: ChangeScope = 'all') {
      if (!current()) return;
      pending.add(scope);
      schedule();
    }
    async function flush() {
      if (!current() || !foreground) return;
      if (writing()) { schedule(); return; }
      running = true;
      const changes = new Set(pending);
      pending.clear();
      const all = changes.has('all');
      const groups = all || changes.has('groups');
      const tasks = groups || changes.has('tasks');
      const notifications = all || changes.has('notifications');
      // Coalesce bursts without starving the last edit or overlapping reads.
      nextRead = Date.now() + (all || changes.size > 2 ? 5500 : 2200);
      const jobs: Promise<unknown>[] = [refreshScreens(changes)];
      if (tasks || notifications) jobs.push(reloadData({ silent: true, tasks, groups, notifications }));
      if (all || changes.has('countdown-events')) jobs.push(refreshCountdowns(true));
      if (all || changes.has('profile')) jobs.push(profile());
      const results = await Promise.allSettled(jobs);
      running = false;
      if (!current()) return;
      if (results.some(result => result.status === 'rejected') && failures < 2) {
        changes.forEach(scope => pending.add(scope));
        nextRead = Date.now() + 5000 * ++failures;
      } else {
        failures = 0;
      }
      schedule();
    }

    const socket = io(server.socket, {
      autoConnect: false,
      forceNew: true,
      withCredentials: false,
      transports: ['websocket'],
      auth: done => {
        if (!current() || !foreground) return;
        void getAccessToken().then(token => {
          if (!current() || !foreground) return;
          if (token) done({ token });
          else { socket.disconnect(); renew(); }
        }).catch(() => {
          if (current()) { socket.disconnect(); renew(); }
        });
      },
      reconnectionDelay: 3000,
      reconnectionDelayMax: 30000,
    });

    // Server disconnects and rejected namespace authentication do not reconnect
    // automatically. Let the normal HTTP interceptor renew a stale token first.
    function renew() {
      if (!current() || !foreground || reconnect) return;
      reconnect = setTimeout(async () => {
        reconnect = undefined;
        if (!current() || !foreground || socket.connected) return;
        try {
          await profile();
          if (current() && foreground && !socket.connected) socket.connect();
        } catch { renew(); }
      }, reconnectDelay);
      reconnectDelay = Math.min(60000, reconnectDelay * 2);
    }

    socket.on('connect', () => {
      if (!current()) { socket.disconnect(); return; }
      reconnectDelay = 3000;
      request();
    });
    socket.on('workspace:changed', (message?: { scope?: unknown }) => request(changeScope(message?.scope)));
    socket.on('notification:new', () => {
      if (!current()) return;
      request('notifications');
      showToast(tr('收到新通知'), 'info');
    });
    socket.on('announcement:published', (payload?: { title?: string }) => {
      if (!current()) return;
      if (payload?.title) showToast('📢 ' + payload.title, 'info');
      request('notifications');
    });
    socket.on('disconnect', reason => { if (reason === 'io server disconnect') renew(); });
    socket.on('connect_error', () => { if (!socket.active) renew(); });
    const unbind = bindRefresh(() => request());
    const subscription = AppState.addEventListener('change', state => {
      if (!current()) return;
      foreground = state === 'active';
      if (!foreground) {
        socket.disconnect();
        return;
      }
      request();
      if (!socket.connected && !socket.active && !reconnect) socket.connect();
    });
    if (foreground) socket.connect();

    return () => {
      stopped = true;
      unbind();
      subscription.remove();
      clearTimeout(timer);
      clearTimeout(reconnect);
      socket.disconnect();
    };
  }, [account, reloadData]);
}
