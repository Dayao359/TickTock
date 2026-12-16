import type { Priority, RepeatRule } from './common';

export type { Priority, RepeatRule } from './common';

export type AdminRole = 'SUPER' | 'NORMAL';
export type AdminStatus = 'ACTIVE' | 'PENDING' | 'DISABLED';

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  status: 'active' | 'pending' | 'disabled';
  createdAt: string;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  taskCount?: number;
}

export interface Admin {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  status: AdminStatus;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface OperationLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetId: string | null;
  targetType: string | null;
  detail: string;
  ip: string;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  targetUserIds: string[] | null;
  status: 'draft' | 'published' | 'offline';
  publishAt: string | null;
  publishedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface SystemConfig {
  defaultGroups: string[];
  focusWorkDuration: number;
  focusShortBreak: number;
  focusLongBreak: number;
  trashAutoClearDays: number;
}

export interface DashboardStats {
  totalUsers: number;
  newUsersToday: number;
  activeUsers7d: number;
  totalTasks: number;
  completedTasksToday: number;
  priorityDistribution: Record<Priority, number>;
  repeatDistribution: Record<RepeatRule, number>;
}

export interface TrendPoint {
  date: string;
  value: number;
  value2?: number;
}

export interface AdminTask {
  id: string;
  title: string;
  userId: string;
  priority: Priority;
  date: string | null;
  groupId: string | null;
  repeatRule: RepeatRule;
  status: 'normal' | 'completed' | 'trash';
  createdAt: string;
}

export interface AdminTaskGroup {
  id: string;
  label: string;
  userId: string;
  color: string;
  taskCount: number;
  createdAt: string;
}
