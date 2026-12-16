import { apiClient } from '@/shared/api/client';
import type { ApiResponse } from '@/shared/api/types';
import type { NotificationSlice, WorkspaceSlice } from '@/state/workspace/types';

export const createNotificationSlice: WorkspaceSlice<NotificationSlice> = (set, get) => ({
  notifications: [],

  markNotificationRead: async (id) => {
    const previousNotifications = get().notifications;
    set((state) => ({
      notifications: state.notifications.map((notification) =>
        notification.id === id ? { ...notification, read: true } : notification,
      ),
    }));
    try {
      await apiClient.put<ApiResponse<{ id: string }>>(`/notifications/${id}/read`);
    } catch (error) {
      console.error('标记通知失败:', error);
      set({ notifications: previousNotifications });
    }
  },

  clearNotifications: async () => {
    const previousNotifications = get().notifications;
    set({ notifications: [] });
    try {
      await apiClient.delete<ApiResponse<void>>('/notifications/all');
    } catch (error) {
      console.error('清空通知失败:', error);
      set({ notifications: previousNotifications });
    }
  },
});
