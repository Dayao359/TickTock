import { normalizeTask, calcNextDate, getTodayStr } from '@/shared/lib/taskUtils';

describe('normalizeTask', () => {
  it('应将后端 priority 转为小写', () => {
    const raw = { id: '1', title: 'Test', priority: 'HIGH' };
    const result = normalizeTask(raw);
    expect(result.priority).toBe('high');
  });

  it('应将后端 repeat 转为小写', () => {
    const raw = { id: '1', title: 'Test', repeat: 'DAILY' };
    const result = normalizeTask(raw);
    expect(result.repeat).toBe('daily');
  });

  it('应解析 JSON 字符串类型的 subtasks', () => {
    const subtasks = [{ id: 's1', title: '子任务', completed: false }];
    const raw = { id: '1', title: 'Test', subtasks: JSON.stringify(subtasks) };
    const result = normalizeTask(raw);
    expect(result.subtasks).toEqual(subtasks);
  });

  it('应解析 JSON 字符串类型的 tags', () => {
    const raw = { id: '1', title: 'Test', tags: '["工作","重要"]' };
    const result = normalizeTask(raw);
    expect(result.tags).toEqual(['工作', '重要']);
  });

  it('应处理已经是数组的 subtasks 和 tags', () => {
    const raw = {
      id: '1',
      title: 'Test',
      subtasks: [{ id: 's1', title: '子任务', completed: false }],
      tags: ['工作'],
    };
    const result = normalizeTask(raw);
    expect(result.subtasks).toHaveLength(1);
    expect(result.tags).toEqual(['工作']);
  });

  it('应处理空/缺失字段并设置默认值', () => {
    const raw = { id: '1', title: 'Test' };
    const result = normalizeTask(raw);
    expect(result.priority).toBe('none');
    expect(result.repeat).toBe('none');
    expect(result.group).toBe('');
    expect(result.groupId).toBeNull();
    expect(result.subtasks).toEqual([]);
    expect(result.tags).toEqual([]);
  });

  it('应从 group 对象中提取 label', () => {
    const raw = { id: '1', title: 'Test', group: { label: '工作' } };
    const result = normalizeTask(raw);
    expect(result.group).toBe('工作');
  });
});

describe('calcNextDate', () => {
  it('daily: 应返回下一天', () => {
    expect(calcNextDate('2026-03-15', 'daily')).toBe('2026-03-16');
  });

  it('weekly: 应返回 7 天后', () => {
    expect(calcNextDate('2026-03-15', 'weekly')).toBe('2026-03-22');
  });

  it('monthly: 应返回下个月同一天', () => {
    expect(calcNextDate('2026-03-15', 'monthly')).toBe('2026-04-15');
  });

  it('monthly: 应处理月末溢出（1月31日 → 2月28日）', () => {
    const result = calcNextDate('2026-01-31', 'monthly');
    expect(result).toBe('2026-02-28');
  });

  it('yearly: 应返回下一年同一天', () => {
    expect(calcNextDate('2026-03-15', 'yearly')).toBe('2027-03-15');
  });

  it('weekday: 周五应跳到下周一', () => {
    // 2026-03-13 是周五
    expect(calcNextDate('2026-03-13', 'weekday')).toBe('2026-03-16');
  });

  it('weekday: 周六应跳到下周一', () => {
    // 2026-03-14 是周六
    expect(calcNextDate('2026-03-14', 'weekday')).toBe('2026-03-16');
  });

  it('none: 应返回相同日期', () => {
    expect(calcNextDate('2026-03-15', 'none')).toBe('2026-03-15');
  });
});

describe('getTodayStr', () => {
  it('应返回 YYYY-MM-DD 格式', () => {
    const result = getTodayStr();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('应返回本地日期', () => {
    const now = new Date();
    const expected = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    expect(getTodayStr()).toBe(expected);
  });
});
