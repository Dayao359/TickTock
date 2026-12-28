import type { StateCreator } from 'zustand';

import type { AppNotification, RepeatOccurrence, Task, TaskGroup } from '@/shared/types';

export type TaskCreateDetails = Pick<Task, 'content' | 'date' | 'priority' | 'tags' | 'attachments'>
  & Partial<Pick<Task, 'subtasks' | 'repeat' | 'repeatDays' | 'repeatAnchor' | 'repeatMonth' |
    'repeatInterval' | 'repeatUnit' | 'legalWorkday' | 'restPolicy' | 'scheduleZone' | 'reminder'>>;

export interface TaskSlice {
  tasks: Task[];
  addTask: (title: string, groupId?: string | null, details?: TaskCreateDetails) => Promise<Task | null>;
  updateTask: (id: string, updates: Partial<Task>) => Promise<boolean>;
  renameTask: (id: string, title: string) => Promise<boolean>;
  setTasksTrashed: (ids: string[], deleted: boolean) => Promise<string[]>;
  softDeleteTask: (id: string) => Promise<void>;
  restoreTask: (id: string) => Promise<void>;
  permanentDeleteTask: (id: string) => Promise<boolean>;
  toggleComplete: (id: string, restoreAt?: string, options?: {
    subtasks?: Task['subtasks'];
    undoRepeat?: RepeatOccurrence;
    onCreated?: (occurrence: RepeatOccurrence) => void;
    onNotice?: (message: string) => void;
  }) => Promise<boolean>;
  togglePin: (id: string) => Promise<void>;
  addSubtask: (taskId: string, title: string) => Promise<void>;
  toggleSubtask: (taskId: string, subtaskId: string) => Promise<void>;
  deleteSubtask: (taskId: string, subtaskId: string) => Promise<void>;
  getTasksByFilter: (filter: string) => Task[];
  searchTasks: (query: string) => Task[];
  reorderTasks: (orderedIds: string[]) => void;
}

export type ListNameOwner = { localId: string } | { accountId: string };

export interface GroupSlice {
  groups: TaskGroup[];
  defaultListName: string | null;
  loadDefaultListName: (owner: ListNameOwner) => Promise<void>;
  addGroup: (label: string, color?: string) => Promise<TaskGroup | null>;
  renameGroup: (id: string, label: string) => Promise<void>;
  updateGroupColor: (id: string, color: string) => Promise<void>;
  deleteGroup: (id: string) => Promise<void>;
}

export interface NotificationSlice {
  notifications: AppNotification[];
  markNotificationRead: (id: string) => Promise<void>;
  clearNotifications: () => Promise<void>;
}

export interface WorkspaceLifecycleSlice {
  hydrated:boolean;
  loading: boolean;
  reloadData: (options?: { silent?: boolean; tasks?: boolean; groups?: boolean; notifications?: boolean }) => Promise<void>;
  clearAll: () => void;
}

export type WorkspaceState = TaskSlice & GroupSlice & NotificationSlice & WorkspaceLifecycleSlice;
export type WorkspaceSlice<T> = StateCreator<WorkspaceState, [], [], T>;
