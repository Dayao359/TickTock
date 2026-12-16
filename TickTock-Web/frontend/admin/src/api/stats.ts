import type { AdminTask as Task, AdminUser, DashboardStats, TrendPoint } from '@ticktock/shared-types/admin';
import { apiClient } from './client';

export const getDashboardStats = async (): Promise<DashboardStats> => {
  const res = await apiClient.get('/admin/stats');
  return res.data;
};

export const getUserTrend = async (days: number): Promise<TrendPoint[]> => {
  const res = await apiClient.get('/admin/stats/users-trend', { params: { days } });
  return res.data;
};

export const getTaskTrend = async (days: number): Promise<TrendPoint[]> => {
  const res = await apiClient.get('/admin/stats/tasks-trend', { params: { days } });
  return res.data;
};

export const getTopUsers = async (): Promise<(AdminUser & { completedCount: number })[]> => {
  const res = await apiClient.get('/admin/stats/top-users');
  return res.data;
};
