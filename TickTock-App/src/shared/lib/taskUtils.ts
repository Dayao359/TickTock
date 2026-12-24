import type { Priority, RepeatRule, SubTask, Task } from '@/shared/types';
import { completionLimits, nextDueDate } from './taskSchedule';

function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function normalizeEnum<T extends string>(value: unknown, fallback: T): T {
  return typeof value === 'string' ? (value.toLowerCase() as T) : fallback;
}

/** 将后端返回的任务数据规范化 */
export function normalizeTask(value: unknown): Task {
  const task = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const groupValue = task.group;
  const group =
    groupValue && typeof groupValue === 'object'
      ? String((groupValue as { label?: unknown }).label ?? '')
      : String(groupValue ?? '');
  const month = Number(task.repeatMonth);
  const interval = Number(task.repeatInterval);
  const repeatUnit = task.repeatUnit === 'week' || task.repeatUnit === 'month' || task.repeatUnit === 'year'
    ? task.repeatUnit : 'day';
  const policy = task.restPolicy;

  return {
    id: String(task.id ?? ''),
    title: String(task.title ?? ''),
    content: String(task.content ?? ''),
    date: String(task.date ?? ''),
    priority: normalizeEnum<Priority>(task.priority, 'none'),
    group,
    groupId: task.groupId ? String(task.groupId) : null,
    completed: Boolean(task.completed),
    completedAt: typeof task.completedAt === 'string' && Number.isFinite(Date.parse(task.completedAt))
      ? new Date(task.completedAt).toISOString() : null,
    deleted: Boolean(task.deleted),
    pinned: Boolean(task.pinned),
    subtasks: parseArray<SubTask>(task.subtasks),
    tags: parseArray<string>(task.tags),
    reminder: String(task.reminder ?? ''),
    reminderFired: Boolean(task.reminderFired),
    repeat: normalizeEnum<RepeatRule>(task.repeat, 'none'),
    repeatDays: Number(task.repeatDays) || 0,
    repeatAnchor: Number(task.repeatAnchor) || null,
    repeatMonth: Number.isInteger(month) && month >= 1 && month <= 12 ? month : null,
    repeatInterval: Number.isInteger(interval) && interval >= 1 && interval <= completionLimits[repeatUnit] ? interval : 7,
    repeatUnit,
    legalWorkday: task.legalWorkday === true,
    restPolicy: policy === 'previous' || policy === 'next' || policy === 'skip' ? policy : 'none',
    scheduleZone: typeof task.scheduleZone === 'string' ? task.scheduleZone : null,
    createdAt: String(task.createdAt ?? ''),
    deletedAt: task.deletedAt ? String(task.deletedAt) : undefined,
    attachments: parseArray<string>(task.attachments),
    sourceId: task.sourceId ? String(task.sourceId) : undefined,
  };
}

/** 根据重复规则计算下一个日期 */
export function calcNextDate(date: string, rule: RepeatRule): string {
  return nextDueDate(date, rule);
}

/** 获取今天的日期字符串 YYYY-MM-DD */
export function getTodayStr(): string {
  return formatLocalDate(new Date());
}
