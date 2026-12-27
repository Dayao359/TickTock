import type { Priority } from '@/shared/types';
import { fields, limits, type Preferences } from '../focus/focusModes';
import { localDay, countdownTarget } from '../countdown/countdownDate';

export const operations = { task: '任务', list: '清单', focus: '专注', habit: '打卡', countdown: '倒计时' };
export type Operation = keyof typeof operations;
export type Draft =
  | { kind: 'task'; title: string; date: string; priority: Priority; time?: string }
  | { kind: 'list'; title: string }
  | { kind: 'focus'; changes: Partial<Pick<Preferences, typeof fields[number]>> }
  | { kind: 'habit'; name: string; count: number; days?: number; weekly: boolean }
  | { kind: 'countdown'; title: string; date: string };
const unclear = '还没看懂要设置什么，请补充具体名称、日期或时长。';
const fail = (error: string) => ({ error });
export const multipleMessage = '请每次输入一个需求。';

export function deletionMessage(input: string) {
  if (!/删除|删掉|清空|移除|删光|删去|\b(?:delete|remove|erase|wipe|purge)\b|\bclear\s+(?:all|my|the|tasks?)\b/i.test(input)) return;
  return /任务|待办|\b(?:tasks?|todos?|to-dos?)\b/i.test(input)
    ? 'AI 暂不支持删除任务。' : 'AI 暂不支持删除或清空数据。';
}
const clean = (s: string) => s.replace(/[「」“”《》]/g, '').replace(/^[ ，,：:]+|[ ，,。！]+$/g, '');
const stripPrefix = (s: string) => clean(s.replace(/^(?:请|帮我|我要|给我|创建|新建|添加|建|设定|增加|一个|一条|个|名为|叫做|叫|\s)+/, ''));

// A quoted name can intentionally include the word 清单. Otherwise it describes the form.
export function listTitle(input: string, suggested?: string) {
  const quoted = input.match(/[「“《"]([^」”》"]+)[」”》"]/);
  if (quoted) return quoted[1].trim();
  const text = stripPrefix(input.trim());
  const explicit = text.match(/^清单\s*(?:名为|叫做?|名称为|[:：])\s*(.+)$/)
    ?? input.match(/(?:名为|叫做?)\s*(.+?)\s*的清单[。！\s]*$/);
  if (explicit) return clean(explicit[1]);
  const title = suggested ?? stripPrefix(text.replace(/^(?:清单|list\b)/i, ''));
  return clean(title).replace(/\s*清单$/, '').trim();
}

function dateFor(t: string, now: Date) {
  const rel = t.match(/今天|明天|后天|today|tomorrow/i);
  const parts = t.match(/(?:(\d{4})[-年/])?(\d{1,2})[-月/](\d{1,2})[日号]?/);
  const d = new Date(now);
  if (parts) {
    const [, y, m, day] = parts;
    d.setFullYear(y ? Number(y) : d.getFullYear(), Number(m) - 1, Number(day));
    if (!y && localDay(d) < localDay(now)) d.setFullYear(d.getFullYear() + 1);
    if (d.getMonth() + 1 !== Number(m) || d.getDate() !== Number(day)) return null;
  } else if (rel) {
    d.setDate(d.getDate() + (/明天|tomorrow/i.test(rel[0]) ? 1 : rel[0] === '后天' ? 2 : 0));
  }
  return { day: localDay(d), matched: parts?.[0] ?? rel?.[0] ?? '' };
}

function clockFor(t: string) {
  const match = t.match(/(上午|下午|中午|早上|晚上)?\s*(\d{1,2}|十[一二]?|[一二两三四五六七八九])(?:点(半|\d{1,2}分?)?|[:：](\d{2}))/);
  if (!match) return { matched: '', time: undefined };
  const [, period, raw, minute, mm] = match;
  let hour = /^\d+$/.test(raw) ? Number(raw) : ['零','一','二','三','四','五','六','七','八','九','十','十一','十二'].indexOf(raw.replace('两', '二'));
  if (period && hour < 12 && /下午|晚上|中午/.test(period)) hour += 12;
  const min = minute === '半' ? 30 : Number(mm ?? minute?.replace('分', '') ?? 0);
  if (hour > 23 || min > 59) return null;
  return { matched: match[0], time: String(hour).padStart(2, '0') + ':' + String(min).padStart(2, '0') };
}

// Parsing never reads the workspace or performs a write.
export function parseCommand(input: string, now = new Date(), allowIncomplete = false): Draft | { error: string } {
  const t = stripPrefix(input.trim()).replace(/明早/g, '明天早上').replace(/明晚/g, '明天晚上')
    .replace(/今早/g, '今天早上').replace(/今晚/g, '今天晚上');
  if (!t) return fail(unclear);
  const blocked = deletionMessage(input);
  if (blocked) return fail(blocked);
  if (/导出|密码|密钥|脚本|api.?key/i.test(t)) return fail('不支持这项操作，未更改任何数据。');
  if (/再帮我|然后|同时创建|再建|并创建|[；;]/.test(t)) return fail(multipleMessage);
  if (/番茄|专注|短休|长休|^(focus|pomodoro)\b/i.test(t)) {
    const patterns = {
      work: /(?:番茄钟?|专注|focus|pomodoro)(?:时长|时间)?(?:改成|改为|设为|设置为|调到|调整为)?\s*(\d+)/i,
      short: /短休(?:息)?(?:时长|时间)?(?:改成|改为|设为)?\s*(\d+)/,
      long: /长休(?:息)?(?:时长|时间)?(?:改成|改为|设为)?\s*(\d+)/,
      rounds: /(?:每|间隔)\s*(\d+)\s*轮/,
    };
    const changes: Partial<Pick<Preferences, typeof fields[number]>> = {};
    if (/\d[.]\d|小时|秒/.test(t)) return fail('请用整数分钟填写时长。');
    for (const key of fields) {
      const match = patterns[key].exec(t);
      if (!match) continue;
      const n = Number(match[1]);
      if (n < 1 || n > limits[key]) return fail('数值超出范围，请填写 1 到 ' + limits[key] + ' 之间的整数。');
      changes[key] = n;
    }
    return Object.keys(changes).length ? { kind: 'focus', changes } : fail('请补充专注或休息的分钟数。');
  }
  if (/清单|^list\b/i.test(t)) {
    if (/整理|添加|拆分|修改|重命名|[，,]/.test(stripPrefix(input.replace(/[「“《"]([^」”》"]+)[」”》"]/g, '')))) {
      return fail('目前仅支持新建单个清单，请填写清单名称。');
    }
    const title = listTitle(input);
    return (title || allowIncomplete) && title.length <= 50 ? { kind: 'list', title } : fail('请填写 1 到 50 字的清单名称。');
  }
  if (/每月|每年|重复/.test(t)) return fail('暂不支持这条重复规则，请填写单次日期。');
  if (/习惯|打卡|每天|每日|每周|^habit\b/i.test(t)) {
    const weekly = t.includes('每周');
    if (weekly && !/每周\s*\d+\s*天|\d+\s*天/.test(t)) return fail('请填写每周打卡几天。');
    const goal = weekly ? /(\d+)\s*天/ : /(\d+)\s*次/;
    const count = Number(t.match(goal)?.[1] ?? 1);
    const streak = t.match(/连续\s*(\d+)\s*天/);
    const name = stripPrefix(t.replace(/习惯|打卡|每天|每日|每周|^habit\b/gi, '').replace(streak?.[0] ?? '', '').replace(goal, ''));
    if ((!name && !allowIncomplete) || name.length > 60) return fail('请填写打卡名称。');
    if (count < 1 || count > (weekly ? 7 : 9999) || (streak && (+streak[1] < 1 || +streak[1] > 9999 || weekly))) return fail('请检查目标次数和天数。');
    return { kind: 'habit', name, count, weekly, days: streak ? +streak[1] : undefined };
  }
  const date = dateFor(t, now);
  const clock = clockFor(t);
  if (!date || !clock) return fail('请检查日期和时间。');
  if (/下周|周[一二三四五六日天]|下个月|后年|明年/.test(t)) return fail('请用具体的月、日填写日期。');
  const rest = clean(t.replace(date.matched, '').replace(clock.matched, ''));
  if (/倒计时|^countdown\b/i.test(t)) {
    const title = stripPrefix(rest.replace(/倒计时|^countdown\b/i, ''));
    if (allowIncomplete && title && title.length <= 80 && !date.matched && !clock.time) {
      return { kind: 'countdown', title, date: '' };
    }
    const target = countdownTarget(date.day, clock.time ?? '');
    return (title || allowIncomplete) && title.length <= 80 && date.matched && target && date.day >= localDay(now)
      ? { kind: 'countdown', title, date: target } : fail('请填写倒计时名称和目标日期。');
  }
  if (/改到|改成|改为|推迟|提前|修改|调整|那个会/.test(t)) return fail('暂时无法修改已有任务，请从任务列表打开对应任务。');
  if (!/任务|提醒|待办|^task\b/i.test(t) && !date.matched && !clock.time) return fail(unclear);
  const priority = /高优先级|重要/.test(t) ? 'high' : /低优先级/.test(t) ? 'low' : /中优先级/.test(t) ? 'medium' : 'none';
  const title = stripPrefix(rest.replace(/任务|待办|提醒我?|^task\b|(?:设为|设置为)?[高中低]优先级/gi, ''));
  if (!title && !allowIncomplete) return fail('请补充任务名称。');
  if (title.length > 160) return fail('任务名称最多 160 字。');
  return { kind: 'task', title, date: date.day, time: clock.time, priority };
}
