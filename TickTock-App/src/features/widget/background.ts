import { restoreServer, scopedAccount } from '@/shared/config/server';
import { reconcileReminders } from '@/features/local/reminders';
import { ToastAndroid } from 'react-native';
import { loadLanguage, t as tr } from '@/shared/i18n';
import { taskMatchesWidgetScope, widgetOwner, widgetRows } from './model';
import { todayWidget } from './native';
import { getTodayStr, normalizeTask } from '@/shared/lib/taskUtils';
import { getAuthUser, getAutoLogin, getPrivacyConsent } from '@/shared/lib/storage';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { selection } from '@/features/local/database';
import { localProfileId, workspaceGeneration } from '@/features/local/context';
import { localRequest } from '@/features/local/repository';
import { fetchPagedData } from '@/shared/api/pagination';
import { tasksApi } from '@/features/tasks/api/tasksApi';

const inFlight = new Set<string>();

async function isCurrent(owner: string) {
  const active = useAuthStore.getState();
  if (!active.loading) return widgetOwner(active) === owner;
  if (!await getPrivacyConsent()) return false;
  const profile = await selection();
  if (profile?.mode === 'local') return owner === 'local:' + profile.id;
  if (profile?.mode === 'login' || await getAutoLogin() === 'false') return false;
  const account = await getAuthUser();
  return !!account && owner === 'account:' + scopedAccount(account.id!);
}

export async function completeWidgetTask({
  owner, id, scope = 'today', completedMillis = Date.now(), completedDay = getTodayStr(),
}: { owner: string; id: string; scope?: string; completedMillis?: number; completedDay?: string }) {
  const key = JSON.stringify([owner, id]);
  if (!todayWidget || inFlight.has(key)) return;
  inFlight.add(key);
  let saved = false;
  try {
    await restoreServer();
    const epoch = workspaceGeneration;
    const local = owner.startsWith('local:') ? owner.slice(6) : null;
    const stillCurrent = async () => await isCurrent(owner) && epoch === workspaceGeneration
      && (!localProfileId || localProfileId === local);
    if (!await stillCurrent()) throw Error('Workspace changed');
    const read = async () => {
      if (!local) return (await fetchPagedData<unknown>('/tasks', 200)).map(normalizeTask);
      const result = await localRequest(local, 'GET', '/tasks');
      if (!Array.isArray(result.data)) throw Error('Tasks unavailable');
      return result.data.map(normalizeTask);
    };
    const rows = await read();
    const task = rows.find(row => row.id === id);
    if (!await stillCurrent()) throw Error('Workspace changed');
    const pending = task && !task.deleted && !task.completed;
    if (pending && !taskMatchesWidgetScope(task, scope, completedDay)) {
      // A rescheduled or moved task may still belong to a different launcher widget.
      await todayWidget.refresh(owner, JSON.stringify(widgetRows(rows)));
      return;
    }
    let unavailable = false;
    if (pending) {
      const change = task.repeat === 'completion'
        ? { completed: true, completedAt: new Date(completedMillis).toISOString() }
        : { completed: true };
      const result = local ? await localRequest(local, 'PUT', '/tasks/' + encodeURIComponent(id), change)
        : await tasksApi.update(id, change);
      if (!result.success) throw Error('Task was not saved');
      unavailable = !!(result.data && 'repeatUnavailable' in result.data && result.data.repeatUnavailable);
    }
    await todayWidget.finish(owner, id, true);
    saved = true;
    if (!await stillCurrent()) return;
    if (unavailable) {
      await loadLanguage();
      ToastAndroid.show(tr('任务已完成，当前日历中没有可用的下期日期'), ToastAndroid.LONG);
    }
    if (widgetOwner(useAuthStore.getState()) === owner) {
      await useWorkspaceStore.getState().reloadData();
    } else {
      // Include the next occurrence created by completing a repeating task while the app is cold.
      const nextTasks = await read();
      await loadLanguage();
      if (!await stillCurrent()) return;
      await Promise.all([
        todayWidget.refresh(owner, JSON.stringify(widgetRows(nextTasks))),
        reconcileReminders(local ?? 'account.' + owner.slice('account:'.length), nextTasks),
      ]);
    }
  } catch (error) {
    if (saved) console.warn('[Today widget] Could not refresh after completion', error);
    else await todayWidget.finish(owner, id, false).catch(() => {});
  } finally {
    inFlight.delete(key);
  }
}
