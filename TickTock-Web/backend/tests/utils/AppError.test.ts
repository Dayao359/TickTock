import { AppError } from '../../src/utils/AppError';

describe('AppError', () => {
  it('creates error with statusCode and message', () => {
    const err = new AppError(404, 'Not found');
    expect(err.statusCode).toBe(404);
    expect(err.message).toBe('Not found');
    expect(err.code).toBe('INTERNAL_ERROR');
    expect(err.name).toBe('AppError');
  });

  it('accepts custom error code', () => {
    const err = new AppError(400, 'Invalid input', 'VALIDATION_ERROR');
    expect(err.statusCode).toBe(400);
    expect(err.message).toBe('Invalid input');
    expect(err.code).toBe('VALIDATION_ERROR');
  });

  it('extends Error', () => {
    const err = new AppError(500, 'Server error');
    expect(err instanceof Error).toBe(true);
    expect(err instanceof AppError).toBe(true);
  });

  it('has a stack trace', () => {
    const err = new AppError(500, 'test');
    expect(err.stack).toBeDefined();
    expect(err.stack).toContain('AppError');
  });
});
