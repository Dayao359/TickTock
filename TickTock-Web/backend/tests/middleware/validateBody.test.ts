import type { Mock } from 'vitest';
import { validateBody } from '../../src/middleware/validateBody';
import { z } from 'zod';
import { Request, Response, NextFunction } from 'express';

describe('validateBody middleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let mockNext: Mock;
  let statusFn: Mock;
  let jsonFn: Mock;

  beforeEach(() => {
    jsonFn = vi.fn();
    statusFn = vi.fn().mockReturnValue({ json: jsonFn });
    mockRes = { status: statusFn, json: jsonFn } as any;
    mockNext = vi.fn();
  });

  const testSchema = z.object({
    name: z.string().min(1),
    age: z.number().int().positive(),
  });

  it('passes valid body to next()', async () => {
    mockReq = { body: { name: 'John', age: 25 } };

    const middleware = validateBody(testSchema);
    await middleware(mockReq as Request, mockRes as Response, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(mockReq.body).toEqual({ name: 'John', age: 25 });
  });

  it('returns 400 for invalid body', async () => {
    mockReq = { body: { name: '', age: -1 } };

    const middleware = validateBody(testSchema);
    await middleware(mockReq as Request, mockRes as Response, mockNext);

    expect(statusFn).toHaveBeenCalledWith(400);
    expect(jsonFn).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        error: expect.objectContaining({ code: 'VALIDATION_ERROR' }),
      }),
    );
    expect(mockNext).not.toHaveBeenCalled();
  });

  it('returns 400 for missing required fields', async () => {
    mockReq = { body: {} };

    const middleware = validateBody(testSchema);
    await middleware(mockReq as Request, mockRes as Response, mockNext);

    expect(statusFn).toHaveBeenCalledWith(400);
    expect(mockNext).not.toHaveBeenCalled();
  });

  it('strips unknown fields via schema', async () => {
    const strictSchema = z.object({ email: z.string().email() });
    mockReq = { body: { email: 'test@example.com', extra: 'field' } };

    const middleware = validateBody(strictSchema);
    await middleware(mockReq as Request, mockRes as Response, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(mockReq.body).toEqual({ email: 'test@example.com' });
  });
});
