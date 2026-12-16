import { create, type StateCreator } from 'zustand';
import { workspaceGeneration } from '@/features/local/context';

import { groupsApi } from '@/features/tasks/api/groupsApi';
import { fetchPagedData } from '@/shared/api/pagination';
import { normalizeTask } from '@/shared/lib/taskUtils';
import type { AppNotification } from '@/shared/types';
import { createGroupSlice } from '@/state/workspace/groupSlice';
import { createNotificationSlice } from '@/state/workspace/notificationSlice';
import { createTaskSlice } from '@/state/workspace/taskSlice';
import type { WorkspaceState } from '@/state/workspace/types';

function normalizeNotification(notification: AppNotification): AppNotification {
  const normalizedType = String(notification.type).toLowerCase();
  const type =
    normalizedType === 'success' || normalizedType === 'warning' ? normalizedType : 'info';
  return { ...notification, type };
}

const build: StateCreator<WorkspaceState> = (setState, get, api) => {
  const epoch = workspaceGeneration;
  let taskRead = 0;
  let notificationRead = 0;
  const guardedSet: typeof setState = (
    partial:
      | WorkspaceState
      | Partial<WorkspaceState>
      | ((s: WorkspaceState) => WorkspaceState | Partial<WorkspaceState>),
  ) => {
    if (epoch === workspaceGeneration) setState(partial);
  };
  const args = [guardedSet, get, api] as const;
  return {
    ...createTaskSlice(...args),
    ...createGroupSlice(...args),
    ...createNotificationSlice(...args),
    loading: false,
    hydrated: false,

    reloadData: async ({ silent = false, tasks = true, groups = true, notifications = true } = {}) => {
      if (epoch !== workspaceGeneration) return;
      const before = get();
      const reads: Promise<void>[] = [];
      if (tasks) {
        const version = ++taskRead;
        if (!silent) guardedSet({ loading: true });
        reads.push(Promise.all([
          fetchPagedData<unknown>('/tasks?includeDeleted=true', 100, silent),
          groups || !before.hydrated ? groupsApi.list(silent) : null,
        ]).then(([rawTasks, groupList]) => {
          if (version !== taskRead || epoch !== workspaceGeneration) return;
          if (get().tasks !== before.tasks || get().groups !== before.groups) {
            if (silent) throw Error('Local edits during task refresh');
            return;
          }
          guardedSet({
            tasks: rawTasks.map(normalizeTask),
            groups: groupList?.data ?? before.groups,
            hydrated: true,
          });
        }).finally(() => {
          if (version === taskRead && get().loading) guardedSet({ loading: false });
        }));
      }
      if (notifications) {
        const version = ++notificationRead;
        reads.push(fetchPagedData<AppNotification>('/notifications', 100, silent).then(items => {
          if (version !== notificationRead || epoch !== workspaceGeneration) return;
          if (get().notifications !== before.notifications) {
            if (silent) throw Error('Local edits during notification refresh');
            return;
          }
          guardedSet({ notifications: items.map(normalizeNotification) });
        }));
      }
      const results = await Promise.allSettled(reads);
      const failed = results.find(result => result.status === 'rejected');
      if (failed && epoch === workspaceGeneration) {
        if (silent) throw failed.reason;
        console.error('Failed to load workspace', failed.reason);
      }
    },

    clearAll: () => {
      setState(build(setState, get, api), true);
    },
  };
};
export const useWorkspaceStore = create<WorkspaceState>()(build);
