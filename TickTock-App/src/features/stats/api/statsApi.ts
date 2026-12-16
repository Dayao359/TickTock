import { apiClient } from '@/shared/api/client';
import type {
  ApiResponse,
  FocusListResponse,
  NotificationListResponse,
  StatsData,
} from '@/shared/api/types';

export const statsApi = {
  getStats: (silent = false) => apiClient.get<ApiResponse<StatsData>>('/stats?days=30', { silent }),

  getFocusSessions: (page = 1, pageSize = 100) =>
    apiClient.get<FocusListResponse>(`/focus-sessions?page=${page}&pageSize=${pageSize}`),

  getNotifications: (page = 1, pageSize = 100) =>
    apiClient.get<NotificationListResponse>(`/notifications?page=${page}&pageSize=${pageSize}`),
};
