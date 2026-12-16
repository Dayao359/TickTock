import { HttpError, checkOwnership } from '../../src/utils/ownership';

describe('HttpError', () => {
  it('creates error with statusCode and body', () => {
    const body = { success: false, error: { code: 'NOT_FOUND', message: 'Task not found' } };
    const err = new HttpError(404, body);
    expect(err.statusCode).toBe(404);
    expect(err.body).toBe(body);
    expect(err.message).toBe('Task not found');
    expect(err instanceof Error).toBe(true);
  });

  it('handles body without error message', () => {
    const err = new HttpError(500, {});
    expect(err.message).toBe('HttpError');
  });
});

describe('checkOwnership()', () => {
  it('returns entity when found', async () => {
    const mockEntity = { id: 'task1', userId: 'user1', title: 'Test' };
    const mockModel = {
      findFirst: vi.fn().mockResolvedValue(mockEntity),
    };

    const result = await checkOwnership(mockModel, 'task1', 'user1', 'Task');
    expect(result).toBe(mockEntity);
    expect(mockModel.findFirst).toHaveBeenCalledWith({
      where: { id: 'task1', userId: 'user1' },
    });
  });

  it('throws HttpError 404 when entity not found', async () => {
    const mockModel = {
      findFirst: vi.fn().mockResolvedValue(null),
    };

    await expect(checkOwnership(mockModel, 'task1', 'user1', 'Task')).rejects.toThrow(HttpError);

    try {
      await checkOwnership(mockModel, 'task1', 'user1', 'Task');
    } catch (err: any) {
      expect(err.statusCode).toBe(404);
      expect(err.body.error.code).toBe('NOT_FOUND');
      expect(err.body.error.message).toContain('Task');
    }
  });

  it('uses default label "Resource" when not provided', async () => {
    const mockModel = {
      findFirst: vi.fn().mockResolvedValue(null),
    };

    try {
      await checkOwnership(mockModel, 'id1', 'user1');
    } catch (err: any) {
      expect(err.body.error.message).toContain('Resource');
    }
  });
});
