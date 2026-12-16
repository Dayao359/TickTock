import type { Admin } from '@ticktock/shared-types/admin';
import { apiClient } from './client';

export const login = async (email: string, password: string): Promise<{ accessToken: string; admin: Admin }> => {
  const res = await apiClient.post('/admin/auth/login', { email, password });
  return res.data;
};

export const logout = async () => {
  await apiClient.post('/admin/auth/logout', undefined, {
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
  });
  return { code: 0, message: 'ok' };
};
