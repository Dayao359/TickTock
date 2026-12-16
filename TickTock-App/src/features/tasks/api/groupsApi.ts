import { apiClient } from '@/shared/api/client';
import type { ApiResponse, GroupListResponse } from '@/shared/api/types';
import type { TaskGroup } from '@/shared/types';

export const groupsApi = {
  list: (silent = false) => apiClient.get('/groups', { silent }) as Promise<GroupListResponse>,

  create: (data: { label: string; color?: string }) =>
    apiClient.post('/groups', data) as Promise<ApiResponse<TaskGroup>>,

  update: (id: string, data: { label?: string; color?: string }) =>
    apiClient.put(`/groups/${id}`, data) as Promise<ApiResponse<TaskGroup>>,

  delete: (id: string) => apiClient.delete(`/groups/${id}`) as Promise<ApiResponse<{ id: string }>>,
};
