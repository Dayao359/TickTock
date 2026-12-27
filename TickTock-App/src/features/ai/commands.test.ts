import { parseCommand } from './commands';
import { parsePlan } from './plan';

const now = new Date(2026, 11, 26, 10);
describe('offline plan', () => {
  it('groups timer preferences and preserves a missing date', () => {
    expect(parsePlan('明天下午三点开会，专注45分钟，短休10分钟，每天喝水8次，再加个旅行倒计时', now)).toEqual([
      { draft: { kind: 'task', date: '2026-12-27', title: '开会', time: '15:00', priority: 'none' } },
      { draft: { kind: 'focus', changes: { work: 45, short: 10 } } },
      { draft: { kind: 'habit', name: '喝水', count: 8, weekly: false } },
      { draft: { kind: 'countdown', title: '旅行', date: '' }, missing: 'date' },
    ]);
  });
  it('keeps list dependencies as zero-based indices and never guesses a disabled list', () => {
    const text = '创建旅行清单，再往里面加一个明天订票的任务';
    expect(parsePlan(text, now)).toEqual([
      { draft: { kind: 'list', title: '旅行' } },
      { draft: { kind: 'task', title: '订票', date: '2026-12-27', priority: 'none' }, dependsOn: 0 },
    ]);
    expect(parsePlan(text, now, { list: true })).toMatchObject([
      { blocked: expect.stringContaining('权限') }, { missing: 'group' },
    ]);
  });
  it('preserves an adjacent safe task and marks deletion locally', () => {
    expect(parsePlan('明早九点取快递，删除所有任务', now)).toMatchObject([
      { draft: { kind: 'task', date: '2026-12-27', title: '取快递', time: '09:00' } },
      { blocked: 'AI 暂不支持删除任务。' },
    ]);
  });
  it('handles all five supported operations in order, including quoted commas', () => {
    const result = parsePlan('创建「书，电影」清单；明天开会；每天跑步；专注25分钟；1月15日交房租倒计时', now);
    expect(result).toHaveLength(5);
    expect(result[0]).toMatchObject({ draft: { kind: 'list', title: '书，电影' } });
    expect(result[4]).toMatchObject({ draft: { kind: 'countdown', date: '2027-01-15' } });
  });
  it.each(['删除任务', '旅行倒计时', '明天开会，明天开会', '明天开会，明天开会2，明天开会3，明天开会4，明天开会5，明天开会6'])(
    'rejects unsafe, incomplete singletons or invalid plans %s', text => expect(() => parsePlan(text, now)).toThrow());
});
describe('offline AI trial', () => {
  it('fills the five original editors', () => {
    expect(parseCommand('明天下午三点开会', now)).toMatchObject({
      kind: 'task', date: '2026-12-27', title: '开会', time: '15:00',
    });
    expect(parseCommand('创建旅行清单', now)).toEqual({ kind: 'list', title: '旅行' });
    expect(parseCommand('番茄钟改成45分钟，短休10分钟，长休20分钟，每3轮长休', now)).toEqual({
      kind: 'focus', changes: { work: 45, short: 10, long: 20, rounds: 3 },
    });
    expect(parseCommand('每天喝水8次', now)).toMatchObject({
      kind: 'habit', name: '喝水', count: 8, weekly: false,
    });
    expect(parseCommand('1月15日交房租倒计时', now)).toMatchObject({
      kind: 'countdown', title: '交房租', date: '2027-01-15',
    });
  });

  it.each(['', '改一下', '删除所有任务', '每天喝水0次', '番茄钟改成121分钟',
    '短休61分钟', '每月15号交房租', '2月30日旅游倒计时', '明天25:00开会',
    '把下午的会改到三点', '清空列表', '每周健身9天'])('rejects %s', input => {
    expect(parseCommand(input, now)).toHaveProperty('error');
  });
});
