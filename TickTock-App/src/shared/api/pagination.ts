import { workspaceGeneration } from '@/features/local/context';
import { apiClient } from '@/shared/api/client';
import type { PaginatedResponse } from '@/shared/api/types';

export async function fetchPagedData<T>(path: string, pageSize = 100, silent = false): Promise<T[]> {
  const epoch = workspaceGeneration;
  const allItems: T[] = [];
  let page = 1;

  while (true) {
    if (epoch !== workspaceGeneration) throw Error('Workspace changed');
    const response = await apiClient.get<PaginatedResponse<T>>(
      `${path}${path.includes('?') ? '&' : '?'}page=${page}&pageSize=${pageSize}`,
      { silent },
    );
    const payload = response.data;
    const items = Array.isArray(payload) ? payload : payload.data;
    const total = response.meta?.total ?? (Array.isArray(payload) ? undefined : payload.total);

    allItems.push(...items);
    if (!total || allItems.length >= total || items.length < pageSize) break;
    page += 1;
  }

  return allItems;
}
