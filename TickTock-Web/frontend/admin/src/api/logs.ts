import type { OperationLog } from '@ticktock/shared-types/admin';
import { apiClient } from './client';

export const getLogs = async (params: {
  page?: number;
  pageSize?: number;
  search?: string;
}): Promise<{ list: OperationLog[]; total: number }> => {
  const res: any = await apiClient.get('/admin/logs', { params });
  return { list: res.data, total: res.meta?.total ?? 0 };
};
