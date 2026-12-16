import { t as tr } from '@/shared/i18n';
import { useEffect, useRef, useState } from 'react';
import NetInfo, { NetInfoState } from '@react-native-community/netinfo';
import { showToast } from '@/shared/components/ui/Toast';

export function useNetworkStatus() {
  const [isConnected, setIsConnected] = useState<boolean | null>(true);
  const previousConnection = useRef<boolean | null>(true);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener((state: NetInfoState) => {
      const connected = state.isConnected ?? true;
      if (previousConnection.current && !connected) {
        showToast(tr("网络已断开，部分功能可能不可用"), 'warning');
      } else if (previousConnection.current === false && connected) {
        showToast(tr("网络已恢复"), 'success');
      }

      previousConnection.current = connected;
      setIsConnected(connected);
    });

    return () => unsubscribe();
  }, []);

  return { isConnected };
}
