import type { Announcement } from '@ticktock/shared-types/admin';
import { apiClient } from './client';

export const getAnnouncements = async (params?: {
  page?: number;
  pageSize?: number;
}): Promise<{ list: Announcement[]; total: number }> => {
  const res: any = await apiClient.get('/admin/announcements', { params });
  return { list: res.data, total: res.meta?.total ?? 0 };
};

export const createAnnouncement = async (data: Partial<Announcement>) => {
  const res = await apiClient.post('/admin/announcements', data);
  return res.data;
};

export const updateAnnouncement = async (id: string, data: Partial<Announcement>) => {
  const res = await apiClient.put(`/admin/announcements/${id}`, data);
  return { code: 0 };
};

export const offlineAnnouncement = async (id: string) => {
  const res = await apiClient.put(`/admin/announcements/${id}/offline`);
  return { code: 0 };
};

export const publishAnnouncement = async (id: string) => {
  const res = await apiClient.put(`/admin/announcements/${id}/publish`);
  return { code: 0 };
};

export const deleteAnnouncement = async (id: string) => {
  const res = await apiClient.delete(`/admin/announcements/${id}`);
  return { code: 0 };
};
