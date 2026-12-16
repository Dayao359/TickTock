import type { Mock } from 'vitest';
import { asyncHandler } from '../../src/utils/asyncHandler';
import { Request, Response, NextFunction } from 'express';

describe('asyncHandler()', () => {
  const mockReq = {} as Request;
  const mockRes = {} as Response;
  let mockNext: Mock;

  beforeEach(() => {
    mockNext = vi.fn();
  });

  it('calls the wrapped function', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const handler = asyncHandler(fn);

    handler(mockReq, mockRes, mockNext);
    await Promise.resolve();

    expect(fn).toHaveBeenCalledWith(mockReq, mockRes, mockNext);
  });

  it('catches rejected promises and passes error to next', async () => {
    const testError = new Error('async error');
    const fn = vi.fn().mockRejectedValue(testError);
    const handler = asyncHandler(fn);

    handler(mockReq, mockRes, mockNext);
    await new Promise((r) => setTimeout(r, 10));

    expect(mockNext).toHaveBeenCalledWith(testError);
  });

  it('does not call next on success', async () => {
    const fn = vi.fn().mockResolvedValue(undefined);
    const handler = asyncHandler(fn);

    handler(mockReq, mockRes, mockNext);
    await new Promise((r) => setTimeout(r, 10));

    expect(mockNext).not.toHaveBeenCalled();
  });
});
