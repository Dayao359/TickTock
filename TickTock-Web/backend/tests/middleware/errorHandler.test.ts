import type { Mock } from 'vitest';
import { errorHandler } from '../../src/middleware/errorHandler';
import { AppError } from '../../src/utils/AppError';
import { HttpError } from '../../src/utils/ownership';
import { Request, Response, NextFunction } from 'express';

describe('errorHandler middleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let mockNext: NextFunction;
  let statusFn: Mock;
  let jsonFn: Mock;

  beforeEach(() => {
    mockReq = {};
    jsonFn = vi.fn();
    statusFn = vi.fn().mockReturnValue({ json: jsonFn });
    mockRes = { status: statusFn, json: jsonFn } as any;
    mockNext = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles AppError with correct status and code', () => {
    const err = new AppError(400, 'Bad request', 'BAD_REQUEST');

    errorHandler(err, mockReq as Request, mockRes as Response, mockNext);

    expect(statusFn).toHaveBeenCalledWith(400);
    expect(jsonFn).toHaveBeenCalledWith({
      success: false,
      error: { code: 'BAD_REQUEST', message: 'Bad request' },
    });
  });

  it('handles HttpError with body as-is', () => {
    const body = { success: false, error: { code: 'NOT_FOUND', message: 'Not found' } };
    const err = new HttpError(404, body);

    errorHandler(err, mockReq as Request, mockRes as Response, mockNext);

    expect(statusFn).toHaveBeenCalledWith(404);
    expect(jsonFn).toHaveBeenCalledWith(body);
  });

  it('handles generic error with status 500', () => {
    const err = new Error('unknown');

    errorHandler(err, mockReq as Request, mockRes as Response, mockNext);

    expect(statusFn).toHaveBeenCalledWith(500);
    expect(jsonFn).toHaveBeenCalledWith({
      success: false,
      error: { code: 'INTERNAL_SERVER_ERROR', message: 'unknown' },
    });
  });

  it('uses err.status when available', () => {
    const err: any = new Error('forbidden');
    err.status = 403;
    err.code = 'FORBIDDEN';

    errorHandler(err, mockReq as Request, mockRes as Response, mockNext);

    expect(statusFn).toHaveBeenCalledWith(403);
    expect(jsonFn).toHaveBeenCalledWith({
      success: false,
      error: { code: 'FORBIDDEN', message: 'forbidden' },
    });
  });
});
