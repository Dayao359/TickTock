import type { Admin, AdminRole, SystemConfig } from '@ticktock/shared-types/admin';
import { apiClient } from './client';

export const getSystemConfig = async (): Promise<SystemConfig> => {
  const res = await apiClient.get('/admin/settings');
  return res.data;
};

export const updateSystemConfig = async (data: Partial<SystemConfig>) => {
  const res = await apiClient.put('/admin/settings', data);
  return { code: 0 };
};

export const getAdmins = async (): Promise<{ list: Admin[]; total: number }> => {
  const res = await apiClient.get('/admin/admins');
  const data = res.data;
  const list = Array.isArray(data) ? data : [];
  return { list, total: list.length };
};

export const createAdmin = async (data: {
  email: string;
  name: string;
  role: AdminRole;
}): Promise<{ admin: Admin; initialPassword: string | null }> => {
  const res = await apiClient.post('/admin/admins', data);
  return res.data;
};

export const deleteAdmin = async (id: string) => {
  const res = await apiClient.delete(`/admin/admins/${id}`);
  return { code: 0 };
};

export const changeAdminPassword = async (id: string, password: string) => {
  await apiClient.put(`/admin/admins/${encodeURIComponent(id)}`, { password });
};
