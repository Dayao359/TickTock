import type { AdminTask as Task } from '@ticktock/shared-types/admin';
import { apiClient } from './client';

export const getTasks = async (params: {
  page?: number;
  pageSize?: number;
  search?: string;
  priority?: string;
  status?: string;
}): Promise<{ list: Task[]; total: number }> => {
  const query: any = { page: params.page, pageSize: params.pageSize };
  if (params.search) query.search = params.search;
  if (params.priority && params.priority !== 'all') query.priority = params.priority.toUpperCase();
  if (params.status && params.status !== 'all') query.status = params.status;
  const res: any = await apiClient.get('/admin/tasks', { params: query });
  return { list: res.data, total: res.meta?.total ?? 0 };
};

export const deleteTask = async (id: string) => {
  const res = await apiClient.delete(`/admin/tasks/${id}`);
  return { code: 0 };
};
