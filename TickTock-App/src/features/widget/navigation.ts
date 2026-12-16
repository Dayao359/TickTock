import { create } from 'zustand';

export type WidgetNavigation = {
  owner: string; action: 'today' | 'create' | 'detail'; id: string; groupId?: string; scope?: string;
};
export function widgetTaskRoute(
  request: WidgetNavigation, tasks: readonly { id: string; groupId?: string | null; deleted?: boolean }[],
) {
  const task = tasks.find(t => t.id === request.id && !t.deleted);
  if (!task) return null;
  if (request.groupId) {
    if (request.groupId !== task.groupId) return null;
    return { pathname: '/list/[listId]/task/[taskId]' as const, params: { listId: request.groupId, taskId: task.id } };
  }
  if (request.scope === 'all') return { pathname: '/task/[id]' as const, params: { id: task.id } };
  return { pathname: '/filter/[filter]/[taskId]' as const, params: { filter: 'today', taskId: task.id } };
}
export const useWidgetNavigation = create<{
  pending: WidgetNavigation | null;
  ready: WidgetNavigation | null;
}>(() => ({ pending: null, ready: null }));

export function receiveWidgetNavigation(request: WidgetNavigation) {
  useWidgetNavigation.setState({ pending: request, ready: null });
}

export function widgetNavigationStep(
  request: WidgetNavigation, owner: string, loading: boolean, workspacePage: boolean, path: string,
) {
  if (loading || !owner) return 'wait';
  if (owner !== request.owner) return 'discard';
  if (!workspacePage) return 'wait';
  return path === '/tasks' ? 'ready' : 'open-tasks';
}

export function takeReadyWidgetNavigation(owner: string): WidgetNavigation | null {
  const { ready, pending } = useWidgetNavigation.getState();
  if (!ready || ready !== pending || owner !== ready.owner) return null;
  useWidgetNavigation.setState({ pending: null, ready: null });
  return ready;
}
