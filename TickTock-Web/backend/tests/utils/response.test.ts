import { success, error } from '../../src/utils/response';
import type { ApiResponse } from '../../src/utils/response';

describe('response utilities', () => {
  describe('success()', () => {
    it('wraps data in success envelope', () => {
      const result = success({ id: '1', name: 'test' });
      expect(result).toEqual({
        success: true,
        data: { id: '1', name: 'test' },
      });
    });

    it('includes meta when provided', () => {
      const result = success([1, 2, 3], { total: 100, page: 2 });
      expect(result.success).toBe(true);
      expect(result.data).toEqual([1, 2, 3]);
      expect(result.meta).toEqual({ total: 100, page: 2 });
    });

    it('handles null data', () => {
      const result = success(null);
      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('handles empty array', () => {
      const result = success([]);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('does not include meta when not provided', () => {
      const result = success('hello');
      expect(result.meta).toBeUndefined();
    });
  });

  describe('error()', () => {
    it('wraps message in error envelope with default code', () => {
      const result = error('something went wrong');
      expect(result).toEqual({
        success: false,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'something went wrong',
        },
      });
    });

    it('uses custom error code', () => {
      const result = error('not found', 'NOT_FOUND');
      expect(result.success).toBe(false);
      expect(result.error!.code).toBe('NOT_FOUND');
      expect(result.error!.message).toBe('not found');
    });

    it('handles empty message', () => {
      const result = error('');
      expect(result.success).toBe(false);
      expect(result.error!.message).toBe('');
    });
  });
});
