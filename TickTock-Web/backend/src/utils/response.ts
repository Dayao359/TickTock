import type { ApiResponse } from '@ticktock/shared-types/common';

export type { ApiResponse };

export function success<T>(data: T, meta?: ApiResponse['meta']): ApiResponse<T> {
  return {
    success: true,
    data,
    meta,
  };
}

export function error(message: string, code: string = 'INTERNAL_ERROR'): ApiResponse {
  return {
    success: false,
    error: {
      code,
      message,
    },
  };
}
