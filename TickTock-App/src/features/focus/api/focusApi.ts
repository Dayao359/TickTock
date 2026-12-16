import { apiClient } from '@/shared/api/client';
import type { ApiResponse, FocusListResponse } from '@/shared/api/types';
import type { FocusSession } from '@/shared/types';
import type { FocusRecord } from '../timerState';

export const focusApi = {
  taskSummary: (taskId: string, silent = false) =>
    apiClient.get<ApiResponse<{ seconds: number; sessions: number }>>(
      `/focus-sessions/summary?taskId=${encodeURIComponent(taskId)}`,
      { handleNotFoundLocally: true, silent },
    ),
  save: (id: string, data: Omit<FocusRecord, 'id'> & { accountId: string }) =>
    apiClient.put<ApiResponse<FocusSession>>(`/focus-sessions/${id}`, data),

  list: (page = 1, pageSize = 100) =>
    apiClient.get(
      `/focus-sessions?page=${page}&pageSize=${pageSize}`,
    ) as Promise<FocusListResponse>,

  create: (data: {
    taskId?: string | null;
    startedAt: string;
    duration: number;
    completed: boolean;
  }) => apiClient.post('/focus-sessions', data) as Promise<ApiResponse<FocusSession>>,
};
