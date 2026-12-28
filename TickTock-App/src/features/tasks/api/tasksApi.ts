import { apiClient } from '@/shared/api/client';
import type { ApiResponse, TaskListResponse } from '@/shared/api/types';
import type { RepeatOccurrence, Task } from '@/shared/types';
import { hasLocalAccountFocus } from '@/features/focus/accountTimer';
import { localProfileId, workspaceGeneration } from '@/features/local/context';
import { t as tr } from '@/shared/i18n';
import { assertRepeatUndoSupported, assertScheduleSupported, needsWorkCalendar } from './workCalendar';

type CreateTask = Pick<Task, 'title'> & Partial<Pick<Task, 'subtasks' | 'groupId' | 'content' | 'date' | 'tags' | 'attachments' |
  'repeatDays' | 'repeatAnchor' | 'repeatMonth' | 'repeatInterval' | 'repeatUnit' | 'restPolicy' |
  'legalWorkday' | 'scheduleZone' | 'reminder'>> & {
  priority?: Uppercase<Task['priority']>;
  repeat?: Uppercase<Task['repeat']>;
};

async function protectAccountFocus(data: Record<string, unknown>) {
  const next = data.undoRepeat;
  if (!next || typeof next !== 'object' || !('id' in next) || typeof next.id !== 'string') return data;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- auth loads the workspace, so resolve it only after initialization.
  const { useAuthStore }: typeof import('@/state/auth/useAuthStore') = require('@/state/auth/useAuthStore');
  const account = useAuthStore.getState().user?.id;
  if (account && !await hasLocalAccountFocus(account, next.id).catch(() => true)) return data;
  const safe = { ...data };
  delete safe.undoRepeat;
  safe.keepNextOccurrence = true;
  return safe;
}

async function writeTask(method: 'post' | 'put', url: string, data: Record<string, unknown>) {
  const epoch = workspaceGeneration;
  if (!localProfileId && data.undoRepeat) {
    data = await protectAccountFocus(data);
    if (epoch !== workspaceGeneration) throw Error(tr('工作区已切换'));
  }
  // Completion-based repeats send completedAt: null on uncheck. Older servers
  // silently discard the keep flag and would remove the next occurrence.
  const guardKeep = data.keepNextOccurrence === true && data.completedAt === null;
  if (!localProfileId && (guardKeep || needsWorkCalendar(data))) {
    if (guardKeep) await assertRepeatUndoSupported();
    else await assertScheduleSupported(data);
    if (epoch !== workspaceGeneration) throw Error(tr('工作区已切换'));
  }
  return apiClient[method]<ApiResponse<Task & {
    repeatCreated?: RepeatOccurrence;
    repeatUndo?: 'removed' | 'preserved';
    repeatUnavailable?: boolean;
  }>>(url, data);
}

export const tasksApi = {
  list: (page = 1, pageSize = 100) =>
    apiClient.get(`/tasks?page=${page}&pageSize=${pageSize}`) as Promise<TaskListResponse>,

  create: (data: CreateTask) => writeTask('post', '/tasks', data),

  update: (id: string, data: Record<string, unknown>) =>
    writeTask('put', `/tasks/${id}`, data),

  delete: (id: string) => apiClient.delete(`/tasks/${id}`) as Promise<ApiResponse<{ id: string }>>,
};
