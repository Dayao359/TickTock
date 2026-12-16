import type { AdminTaskGroup as TaskGroup } from '@ticktock/shared-types/admin';
import { apiClient } from './client';

export const getGroups = async (params: {
  page?: number;
  pageSize?: number;
  search?: string;
}): Promise<{ list: TaskGroup[]; total: number }> => {
  const res: any = await apiClient.get('/admin/groups', { params });
  return { list: res.data, total: res.meta?.total ?? 0 };
};

export const deleteGroup = async (id: string) => {
  const res = await apiClient.delete(`/admin/groups/${id}`);
  return { code: 0 };
};
