import { useEffect, useState } from 'react';
import { useUIStore, type StartPage } from '@/state/ui/useUIStore';
import { Redirect } from 'expo-router';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { resumeTab } from '@/shared/lib/workspaceResume';

export default function Index() {
  const { isAuthenticated, localId, syncPending, loading, user, privacyAccepted } = useAuthStore();
  const userKey = user?.id ?? user?.email;
  const hasWorkspace = privacyAccepted && (isAuthenticated || !!localId);
  const ready = useUIStore((s) => s.initialTaskFilter !== null);
  const page = useUIStore((s) => s.startPage);
  const [target, setTarget] = useState<StartPage>();
  useEffect(() => {
    if (!ready || loading || !hasWorkspace || !userKey) return;
    let active = true;
    void resumeTab(userKey, page).then((tab) => {
      if (active) setTarget(tab);
    });
    return () => {
      active = false;
    };
  }, [userKey, ready, loading, hasWorkspace, page]);
  if (loading) return null;
  if (!hasWorkspace) return <Redirect href="/(auth)/login" />;
  if (!ready) return null;
  if (syncPending && isAuthenticated) return <Redirect href={{ pathname: '/settings', params: { section: 'data' } }} />;
  return target ? <Redirect href={`/${target}`} /> : null;
}
