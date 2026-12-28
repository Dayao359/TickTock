import type { RepeatUnit, RestPolicy } from '@/shared/lib/taskSchedule';

/** 优先级 */
export type Priority = 'high' | 'medium' | 'low' | 'none';

/** 重复规则 */
export type RepeatRule = 'none' | 'daily' | 'weekday' | 'weekly' | 'monthly' | 'yearly' | 'completion';

// An occurrence ID can be reused when a completion-based task is checked again.
export type RepeatOccurrence = { id: string; createdAt: string };

/** 子任务 */
export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
}

/** Original calendar date. Negative months denote leap months in the lunar calendar. */
export interface AnnualDate {
  kind: 'birthday' | 'anniversary';
  lunar: boolean;
  year: number | null;
  month: number;
  day: number;
}

/** 倒计时事件 */
export interface CountdownEvent {
  id: string;
  title: string;
  targetDate: string;
  color: string;
  annual?: AnnualDate | null;
}

/** 任务 */
export interface Task {
  id: string;
  title: string;
  content: string;
  date: string;
  priority: Priority;
  group: string;
  groupId: string | null;
  completed: boolean;
  completedAt?: string | null;
  deleted: boolean;
  pinned: boolean;
  subtasks: SubTask[];
  tags: string[];
  reminder: string;
  reminderFired: boolean;
  repeat: RepeatRule;
  repeatDays?: number; // Sunday = bit 0; zero follows the due date's weekday.
  repeatAnchor?: number | null;
  repeatMonth?: number | null; // Original month for yearly rules, before shifting the due date.
  repeatInterval?: number;
  repeatUnit?: RepeatUnit;
  legalWorkday?: boolean;
  restPolicy?: RestPolicy;
  scheduleZone?: string | null;
  createdAt: string;
  deletedAt?: string;
  sourceId?: string;
  attachments?: string[];
}

/** 任务分组 */
export interface TaskGroup {
  id: string;
  label: string;
  color: string;
}

/** 用户 */
export interface User {
  id?: string;
  email: string;
  name: string;
  avatar?: string;
}

/** 专注记录 */
export interface FocusSession {
  id: string;
  taskId: string | null;
  startedAt: string;
  duration: number;
  completed: boolean;
}

/** 通知 */
export interface AppNotification {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning';
  time: string;
  read: boolean;
}
