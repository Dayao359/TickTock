import type { AdminTask as Task, AdminUser, OperationLog } from '@ticktock/shared-types/admin';
import { apiClient } from './client';

export const getUsers = async (params: {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
}): Promise<{ list: AdminUser[]; total: number }> => {
  const query: any = { page: params.page, pageSize: params.pageSize };
  if (params.search) query.search = params.search;
  if (params.status && params.status !== 'all') query.status = params.status;
  const res: any = await apiClient.get('/admin/users', { params: query });
  return { list: res.data, total: res.meta?.total ?? 0 };
};

export const getUserDetail = async (id: string): Promise<AdminUser> => {
  const res = await apiClient.get(`/admin/users/${id}`);
  return res.data;
};

export const updateUserStatus = async (id: string, status: 'active' | 'pending' | 'disabled') => {
  const res = await apiClient.put(`/admin/users/${id}/status`, { status });
  return { code: 0 };
};

export const resetUserPassword = async (id: string, newPassword: string) => {
  await apiClient.post(`/admin/users/${encodeURIComponent(id)}/reset-password`, { newPassword });
};

export const deleteUser = async (id: string) => {
  const res = await apiClient.delete(`/admin/users/${id}`);
  return { code: 0 };
};

export const getUserTasks = async (id: string): Promise<Task[]> => {
  const res = await apiClient.get(`/admin/users/${id}/tasks`);
  return res.data;
};

export const getUserLogs = async (id: string): Promise<OperationLog[]> => {
  const res = await apiClient.get(`/admin/users/${id}/logs`);
  return res.data;
};
