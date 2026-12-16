import { parsePagination, paginatedResponse } from '../../src/utils/pagination';

describe('parsePagination()', () => {
  it('returns defaults when no query params', () => {
    const result = parsePagination({});
    expect(result).toEqual({ skip: 0, take: 10, page: 1, pageSize: 10 });
  });

  it('parses page and pageSize from query', () => {
    const result = parsePagination({ page: '3', pageSize: '20' });
    expect(result).toEqual({ skip: 40, take: 20, page: 3, pageSize: 20 });
  });

  it('uses custom default pageSize', () => {
    const result = parsePagination({}, { pageSize: 50 });
    expect(result).toEqual({ skip: 0, take: 50, page: 1, pageSize: 50 });
  });

  it('clamps pageSize to maxPageSize', () => {
    const result = parsePagination({ pageSize: '9999' }, { maxPageSize: 100 });
    expect(result.pageSize).toBe(100);
    expect(result.take).toBe(100);
  });

  it('defaults maxPageSize to 1000', () => {
    const result = parsePagination({ pageSize: '2000' });
    expect(result.pageSize).toBe(1000);
  });

  it('clamps page to minimum of 1', () => {
    const result = parsePagination({ page: '-5' });
    expect(result.page).toBe(1);
    expect(result.skip).toBe(0);
  });

  it('falls back to default for pageSize=0 (falsy parseInt)', () => {
    const result = parsePagination({ pageSize: '0' });
    // parseInt('0') is 0 which is falsy, so || falls back to defaultPageSize
    expect(result.pageSize).toBe(10);
  });

  it('clamps pageSize to minimum of 1', () => {
    const result = parsePagination({ pageSize: '-5' });
    expect(result.pageSize).toBe(1);
  });

  it('handles non-numeric values gracefully', () => {
    const result = parsePagination({ page: 'abc', pageSize: 'xyz' });
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(10);
  });

  it('calculates skip correctly for various pages', () => {
    expect(parsePagination({ page: '1', pageSize: '10' }).skip).toBe(0);
    expect(parsePagination({ page: '2', pageSize: '10' }).skip).toBe(10);
    expect(parsePagination({ page: '5', pageSize: '25' }).skip).toBe(100);
  });
});

describe('paginatedResponse()', () => {
  it('creates paginated success response', () => {
    const items = [{ id: 1 }, { id: 2 }];
    const result = paginatedResponse(items, 50, 3);
    expect(result).toEqual({
      success: true,
      data: items,
      meta: { total: 50, page: 3 },
    });
  });

  it('handles empty items', () => {
    const result = paginatedResponse([], 0, 1);
    expect(result.success).toBe(true);
    expect(result.data).toEqual([]);
    expect(result.meta).toEqual({ total: 0, page: 1 });
  });
});
