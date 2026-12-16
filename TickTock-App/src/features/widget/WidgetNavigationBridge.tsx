import { useEffect } from 'react';
import { usePathname, useRouter, useSegments } from 'expo-router';
import { cancelRestoredPath, useViewState } from '@/shared/lib/workspaceResume';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useUIStore } from '@/state/ui/useUIStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { widgetOwner } from './model';
import { todayWidget } from './native';
import { receiveWidgetNavigation, useWidgetNavigation, widgetNavigationStep, widgetTaskRoute } from './navigation';

export default function WidgetNavigationBridge() {
  const path = usePathname();
  const segments: readonly string[] = useSegments();
  const [section, navigator] = segments;
  const inTaskDetail = section === 'task' || segments[segments.length - 1] === '[taskId]';
  const router = useRouter();
  const owner = useAuthStore(widgetOwner);
  const loading = useAuthStore(s => s.loading || s.syncPending);
  const hydrated = useWorkspaceStore(s => s.hydrated);
  const request = useWidgetNavigation(s => s.pending);

  useEffect(() => {
    const module = todayWidget;
    if (!module?.takeNavigation) return;
    const read = () => {
      const next = module.takeNavigation();
      if (next) receiveWidgetNavigation(next);
    };
    const listener = module.addListener('onNavigation', read);
    read();
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (!request) return;
    // The index route first restores the selected profile's start page. Let that
    // redirect finish before we override it with the user's desktop tap.
    const workspacePage = !!section && section !== '(auth)' && path !== '/';
    const step = widgetNavigationStep(request, owner, loading, workspacePage, path);
    if (step === 'wait') return;
    if (step === 'discard') {
      useWidgetNavigation.setState({ pending: null, ready: null });
      return;
    }
    cancelRestoredPath();
    useViewState.setState({ filter: 'today' });
    useUIStore.setState({ pendingStartPage: null, isSettingsOpen: false });
    if (inTaskDetail && request.action === 'detail') {
      if (!hydrated) return;
      const target = widgetTaskRoute(request, useWorkspaceStore.getState().tasks);
      useWidgetNavigation.setState({ pending: null, ready: null });
      // A pop followed immediately by a push can lose the new detail while the stack animates.
      if (target) router.replace(target);
      else router.dismissTo('/tasks');
    } else if (step === 'ready') useWidgetNavigation.setState({ ready: request });
    else if (navigator === '(tabs)') router.navigate('/tasks');
    else router.dismissTo('/tasks');
  }, [request, owner, loading, hydrated, inTaskDetail, section, navigator, path, router]);
  return null;
}
