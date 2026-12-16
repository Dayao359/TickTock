import { apiClient } from '@/shared/api/client';
import type { ApiResponse, CountdownListResponse } from '@/shared/api/types';
import type { CountdownEvent } from '@/shared/types';

export const countdownApi = {
  list: (silent = false) => apiClient.get('/countdown-events', { silent }) as Promise<CountdownListResponse>,

  create: (data: { title: string; targetDate: string; color: string }) =>
    apiClient.post('/countdown-events', data) as Promise<ApiResponse<CountdownEvent>>,

  update: (id: string, data: { title: string; targetDate: string; color: string }) =>
    apiClient.put('/countdown-events/' + encodeURIComponent(id), data) as Promise<ApiResponse<CountdownEvent>>,

  delete: (id: string) =>
    apiClient.delete(`/countdown-events/${id}`) as Promise<ApiResponse<{ id: string }>>,
};
