import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard } from 'react-native';
import { usePathname } from 'expo-router';
import { hasAppDialog } from '@/shared/components/ui/AppDialog';
import { useTranslation } from '@/shared/i18n';
import { startPages, useUIStore } from '@/state/ui/useUIStore';
import { postponeUpdate, startupOffer, type UpdateOffer } from '../startupUpdate';
import { isUpdateBusy, startApk, startUpdate } from '../updateTransfer';
import StartupUpdateCard from './StartupUpdateCard';

function canPresent() {
  return AppState.currentState === 'active' && !useUIStore.getState().isSettingsOpen &&
    !Keyboard.isVisible() && !hasAppDialog() && !isUpdateBusy();
}

// Keep this outside the keyed navigation stack. Changing account or returning from
// the installer must not count as another cold start.
export default function StartupUpdate({ enabled }: { enabled: boolean }) {
  const path = usePathname();
  const home = enabled && path.startsWith('/') && Object.hasOwn(startPages, path.slice(1));
  const attempted = useRef(false);
  const locked = useRef(false);
  const [offer, setOffer] = useState<UpdateOffer | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const tr = useTranslation();

  useEffect(() => {
    if (!home) {
      setOffer(null);
      return;
    }
    if (attempted.current) return;
    let visible = true;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        visible = false;
        attempted.current = true;
      }
    });
    // Let initial redirects and the first screen animation settle before networking.
    const timer = setTimeout(async () => {
      attempted.current = true;
      if (!visible || !canPresent()) return;
      const next = await startupOffer();
      if (next && visible && canPresent()) setOffer(next);
    }, 850);
    return () => {
      visible = false;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [home]);

  if (!home || !offer) return null;
  function later() {
    if (locked.current || !offer) return;
    locked.current = true;
    setOffer(null);
    void postponeUpdate(offer);
  }
  async function update() {
    if (locked.current || !offer) return;
    locked.current = true;
    setError('');
    if (offer.kind === 'ota') {
      setOffer(null);
      void startUpdate();
      return;
    }
    setPending(true);
    try {
      // startApk also verifies the recovered build before going straight to installation.
      await startApk(offer.release.build);
      setOffer(null);
    } catch {
      setError(tr('安装包下载失败，请重试'));
      locked.current = false;
    } finally {
      setPending(false);
    }
  }
  return <StartupUpdateCard offer={offer} later={later} update={update} pending={pending} error={error} />;
}
