import { t as tr } from '@/shared/i18n';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import NetInfo, { NetInfoState } from '@react-native-community/netinfo';
import { showToast } from '@/shared/components/ui/Toast';

export function useNetworkStatus() {
  const [isConnected, setIsConnected] = useState<boolean | null>(true);
  const previousConnection = useRef<boolean | null>(true);

  const pending = useAuthStore(s => s.sessionPending);
  useEffect(() => {
    if (!pending) return;
    const retry = () => {
      if (AppState.currentState !== 'background' && previousConnection.current !== false)
        void useAuthStore.getState().retrySession();
    };
    const timers = [3000, 15000].map(delay => setTimeout(retry, delay));
    const sub = AppState.addEventListener('change', state => { if (state === 'active') retry(); });
    return () => {
      timers.forEach(clearTimeout);
      sub.remove();
    };
  }, [pending]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state: NetInfoState) => {
      const connected = state.isConnected !== false && state.isInternetReachable !== false;
      if (previousConnection.current && !connected) {
        showToast(tr("网络已断开，部分功能可能不可用"), 'warning');
      } else if (previousConnection.current === false && connected) {
        showToast(tr("网络已恢复"), 'success');
        const auth = useAuthStore.getState();
        if (auth.sessionPending) void auth.retrySession();
        else if (auth.isAuthenticated && !auth.localId && !auth.syncPending)
          void useWorkspaceStore.getState().reloadData({ silent: true }).catch(() => undefined);
      }

      previousConnection.current = connected;
      setIsConnected(connected);
    });

    return () => unsubscribe();
  }, []);

  return { isConnected };
}
