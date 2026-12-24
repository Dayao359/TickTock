import { apiClient } from '@/shared/api/client';
import type { ApiResponse, TaskListResponse } from '@/shared/api/types';
import type { Task } from '@/shared/types';
import { localProfileId, workspaceGeneration } from '@/features/local/context';
import { t as tr } from '@/shared/i18n';
import { assertScheduleSupported, needsWorkCalendar } from './workCalendar';

type CreateTask = Pick<Task, 'title'> & Partial<Pick<Task, 'groupId' | 'content' | 'date' | 'tags' | 'attachments' |
  'repeatDays' | 'repeatAnchor' | 'repeatMonth' | 'repeatInterval' | 'repeatUnit' | 'restPolicy' |
  'legalWorkday' | 'scheduleZone' | 'reminder'>> & {
  priority?: Uppercase<Task['priority']>;
  repeat?: Uppercase<Task['repeat']>;
};

async function writeTask(method: 'post' | 'put', url: string, data: Record<string, unknown>) {
  if (!localProfileId && needsWorkCalendar(data)) {
    const epoch = workspaceGeneration;
    await assertScheduleSupported(data);
    if (epoch !== workspaceGeneration) throw Error(tr('工作区已切换'));
  }
  return apiClient[method]<ApiResponse<Task & { repeatUndo?: 'removed' | 'preserved'; repeatUnavailable?: boolean }>>(url, data);
}

export const tasksApi = {
  list: (page = 1, pageSize = 100) =>
    apiClient.get(`/tasks?page=${page}&pageSize=${pageSize}`) as Promise<TaskListResponse>,

  create: (data: CreateTask) => writeTask('post', '/tasks', data),

  update: (id: string, data: Record<string, unknown>) =>
    writeTask('put', `/tasks/${id}`, data),

  delete: (id: string) => apiClient.delete(`/tasks/${id}`) as Promise<ApiResponse<{ id: string }>>,
};
