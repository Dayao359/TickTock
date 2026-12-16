import { apiClient } from '@/shared/api/client';
import type { ApiResponse, TaskListResponse } from '@/shared/api/types';
import type { Priority, Task } from '@/shared/types';

export const tasksApi = {
  list: (page = 1, pageSize = 100) =>
    apiClient.get(`/tasks?page=${page}&pageSize=${pageSize}`) as Promise<TaskListResponse>,

  create: (data: {
    title: string;
    groupId?: string | null;
    date?: string;
    content?: string;
    priority?: Uppercase<Priority>;
    tags?: string[];
  }) => apiClient.post('/tasks', data) as Promise<ApiResponse<Task>>,

  update: (id: string, data: Record<string, unknown>) =>
    apiClient.put(`/tasks/${id}`, data) as Promise<ApiResponse<Task>>,

  delete: (id: string) => apiClient.delete(`/tasks/${id}`) as Promise<ApiResponse<{ id: string }>>,
};
