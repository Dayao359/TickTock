import { apiClient } from '@/shared/api/client';
import type { ApiResponse, CountdownListResponse } from '@/shared/api/types';
import type { CountdownEvent } from '@/shared/types';

export const countdownApi = {
  list: (silent = false) => apiClient.get('/countdown-events', { silent }) as Promise<CountdownListResponse>,

  create: (data: Omit<CountdownEvent, 'id'>) =>
    apiClient.post('/countdown-events', data) as Promise<ApiResponse<CountdownEvent>>,

  update: (id: string, data: Omit<CountdownEvent, 'id'>) =>
    apiClient.put('/countdown-events/' + encodeURIComponent(id), data) as Promise<ApiResponse<CountdownEvent>>,

  delete: (id: string) =>
    apiClient.delete(`/countdown-events/${id}`) as Promise<ApiResponse<{ id: string }>>,
};
