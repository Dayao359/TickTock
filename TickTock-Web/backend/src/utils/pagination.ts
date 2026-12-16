import { ApiResponse } from './response';

export function parsePagination(
  query: any,
  defaults?: { pageSize?: number; maxPageSize?: number },
): { skip: number; take: number; page: number; pageSize: number } {
  const maxPageSize = defaults?.maxPageSize ?? 1000;
  const defaultPageSize = defaults?.pageSize ?? 10;

  const page = Math.max(1, parseInt(query.page as string) || 1);
  const pageSize = Math.min(Math.max(1, parseInt(query.pageSize as string) || defaultPageSize), maxPageSize);

  return {
    skip: (page - 1) * pageSize,
    take: pageSize,
    page,
    pageSize,
  };
}

export function paginatedResponse<T>(items: T[], total: number, page: number): ApiResponse<T[]> {
  return {
    success: true,
    data: items,
    meta: { total, page },
  };
}
