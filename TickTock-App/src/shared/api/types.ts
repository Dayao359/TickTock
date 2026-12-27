import type {
  AppNotification,
  CountdownEvent,
  FocusSession,
  Task,
  TaskGroup,
  User,
} from '@/shared/types';

export interface ApiMeta {
  total?: number;
  page?: number;
  pageSize?: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: ApiMeta;
}

export type PaginatedPayload<T> =
  | T[]
  | {
      data: T[];
      total?: number;
      page?: number;
      pageSize?: number;
    };

export type PaginatedResponse<T> = ApiResponse<PaginatedPayload<T>>;

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
}

export type AuthUser = Pick<User, 'id' | 'email' | 'name' | 'avatar'>;

export interface LoginData extends AuthTokens {
  user: AuthUser;
}

export interface RegisterData extends Partial<LoginData> {
  pending?: boolean;
  message?: string;
}

export interface MessageData {
  message?: string;
}

export interface MeData {
  user: User;
}

export interface UpdateProfileData {
  user: User;
}

export interface StatsData {
  tasks?: {
    total?: number;
    completed?: number;
    completionRate?: number;
  };
  focus?: {
    todayMinutes?: number;
    totalMinutes?: number;
  };
  charts?: {
    dailyCompletion?: { date?: string; count?: number }[];
    dailyFocus?: { date: string; minutes: number; seconds?: number }[];
    priorityDistribution?: { priority?: string; count?: number }[];
  };
  weeklyData?: number[];
  monthlyData?: number[];
  totalTasks?: number;
  completedTasks?: number;
  totalFocusMinutes?: number;
  completionRate?: number;
  priorityDistribution?: {
    high: number;
    medium: number;
    low: number;
    none: number;
  };
}

export type TaskListResponse = PaginatedResponse<Task>;
export type GroupListResponse = ApiResponse<TaskGroup[]>;
export type FocusListResponse = PaginatedResponse<FocusSession>;
export type CountdownListResponse = ApiResponse<CountdownEvent[]>;
export type NotificationListResponse = PaginatedResponse<AppNotification>;
