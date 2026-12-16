export type Priority = 'high' | 'medium' | 'low' | 'none';

export type RepeatRule = 'none' | 'daily' | 'weekday' | 'weekly' | 'monthly' | 'yearly';

export interface PaginationMeta {
  total: number;
  page: number;
  pageSize?: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  meta?: PaginationMeta;
}
