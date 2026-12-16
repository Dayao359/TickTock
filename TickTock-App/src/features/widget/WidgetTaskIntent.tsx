import { useEffect } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { useOpenTaskInput } from '@/features/tasks/components/TaskInputDialog';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { widgetOwner } from './model';
import { takeReadyWidgetNavigation, useWidgetNavigation, widgetTaskRoute } from './navigation';

export default function WidgetTaskIntent() {
  const ready = useWidgetNavigation(s => s.ready);
  const path = usePathname();
  const owner = useAuthStore(widgetOwner);
  const loading = useAuthStore(s => s.loading);
  const hydrated = useWorkspaceStore(s => s.hydrated);
  const router = useRouter();
  const open = useOpenTaskInput();
  useEffect(() => {
    if (!ready || path !== '/tasks' || loading || ((ready.action === 'detail' || ready.groupId) && !hydrated)) return;
    const request = takeReadyWidgetNavigation(owner);
    if (request?.action === 'create') {
      if (request.groupId && !useWorkspaceStore.getState().groups.some(group => group.id === request.groupId)) return;
      open({ kind: 'createTask', groupId: request.groupId });
    }
    if (request?.action === 'detail') {
      const target = widgetTaskRoute(request, useWorkspaceStore.getState().tasks);
      if (target) router.push(target);
    }
  }, [ready, path, owner, loading, hydrated, router, open]);
  return null;
}
