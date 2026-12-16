import type { Priority, RepeatRule } from './common';

export type { Priority, RepeatRule } from './common';

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface CountdownEvent {
  id: string;
  title: string;
  targetDate: string;
  color: string;
}

export interface CustomerTask {
  attachments?: string[];
  id: string;
  title: string;
  content: string;
  date: string;
  priority: Priority;
  group: string;
  groupId: string | null;
  completed: boolean;
  deleted: boolean;
  pinned: boolean;
  subtasks: SubTask[];
  tags: string[];
  reminder: string;
  reminderFired: boolean;
  repeat: RepeatRule;
  repeatDays?: number;
  repeatAnchor?: number | null;
  scheduleZone?: string | null;
  createdAt: string;
  deletedAt?: string;
  sourceId?: string;
}

export interface CustomerTaskGroup {
  id: string;
  label: string;
  color: string;
}

export interface User {
  email: string;
  name: string;
}

export interface FocusSession {
  id: string;
  taskId: string | null;
  startedAt: string;
  duration: number;
  completed: boolean;
}

export interface AppNotification {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning';
  time: string;
  read: boolean;
}
