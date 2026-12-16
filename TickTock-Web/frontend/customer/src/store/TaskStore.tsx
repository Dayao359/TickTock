import { activeSession } from '../api/client';
import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import type {
  AppNotification,
  CustomerTask as Task,
  CustomerTaskGroup as TaskGroup,
  SubTask,
} from '@ticktock/shared-types/customer';
import type { Backup } from '../mobile/local/model';
import { Workspace, useWorkspace } from '../mobile/workspace';
import { useAuth, useAuthStore } from './AuthStore';
import { accountWorkspace, RefreshListeners, type Scope } from '../realtime/workspace';
import { observeWorkspace } from '../realtime/socket';

// 将后端返回的任务数据规范化（大小写、JSON字段等）
function normalizeTask(t: any): Task {
  return {
    ...t,
    priority: typeof t.priority === 'string' ? t.priority.toLowerCase() : t.priority || 'none',
    repeat: typeof t.repeat === 'string' ? t.repeat.toLowerCase() : t.repeat || 'none',
    group: t.group?.label || t.group || '',
    groupId: t.groupId || null,
    subtasks: typeof t.subtasks === 'string' ? JSON.parse(t.subtasks || '[]') : t.subtasks || [],
    attachments: typeof t.attachments === 'string' ? JSON.parse(t.attachments || '[]') : t.attachments || [],
    tags: typeof t.tags === 'string' ? JSON.parse(t.tags || '[]') : t.tags || [],
  };
}

/* ─── Context ─── */
type TaskOptions = Partial<Pick<Task, 'date' | 'priority' | 'content' | 'tags' | 'attachments' | 'subtasks'
  | 'repeat' | 'reminder' | 'repeatDays' | 'repeatAnchor' | 'scheduleZone'>> & { localPictures?: Backup['images'] };
interface TaskContextType {
  tasks: Task[];
  hydrated: boolean;
  groups: TaskGroup[];
  notifications: AppNotification[];
  // Task CRUD
  addTask: (title: string, group?: string, options?: TaskOptions) => Promise<Task | null>;
  updateTask: (id: string, updates: Partial<Task>) => Promise<void>;
  saveTask: (id: string, updates: Partial<Task>) => Promise<boolean>;
  softDeleteTask: (id: string) => Promise<void>;
  restoreTask: (id: string) => Promise<void>;
  permanentDeleteTask: (id: string) => Promise<void>;
  emptyTrash: () => Promise<void>;
  toggleComplete: (id: string) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  // Subtask
  addSubtask: (taskId: string, title: string) => Promise<void>;
  toggleSubtask: (taskId: string, subtaskId: string) => Promise<void>;
  deleteSubtask: (taskId: string, subtaskId: string) => Promise<void>;
  // Groups
  addGroup: (label: string, color?: string) => Promise<boolean>;
  renameGroup: (id: string, label: string) => Promise<boolean>;
  updateGroupColor: (id: string, color: string) => Promise<void>;
  deleteGroup: (id: string) => Promise<void>;
  // Queries
  getTasksByFilter: (filter: string) => Task[];
  searchTasks: (query: string) => Task[];
  // Notifications
  addNotification: (message: string, type?: AppNotification['type']) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  clearNotifications: () => Promise<void>;
  // Reminder
  markReminderFired: (id: string) => Promise<void>;
  reloadData: () => Promise<void>;
}

const TaskContext = createContext<TaskContextType | undefined>(undefined);

export function TaskProvider({ children }: { children: React.ReactNode }) {
  const workspace = useWorkspace();
  const { user, isAuthenticated } = useAuth();
  const session = workspace.profileId ? undefined : activeSession();
  const id = isAuthenticated && user?.id === session?.id ? session?.id : undefined;
  const login = session?.generation;
  const account = useMemo(() => id && login ? accountWorkspace(id, login) : undefined, [id, login]);
  if (!workspace.profileId && !account) return null;

  return <Workspace.Provider key={workspace.profileId ? 'local:' + workspace.profileId : 'account:' + login}
    value={account || workspace}>
    <RefreshListeners.Provider value={account?.listeners ?? null}>
      <TaskStore account={account}>{children}</TaskStore>
    </RefreshListeners.Provider>
  </Workspace.Provider>;
}

function TaskStore({ children, account }: { children: React.ReactNode; account?: ReturnType<typeof accountWorkspace> }) {
  const { client: apiClient, profileId } = useWorkspace();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [groups, setGroups] = useState<TaskGroup[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const latest = useRef({ tasks: 0, groups: 0, notifications: 0, profile: 0 });
  const lifetime = useRef<AbortController | null>(null);

  const read = useCallback(async (changes: Set<Scope>, silent: boolean, initial = false) => {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted) return;
    if (account) await account.idle();
    if (signal.aborted) return;
    const options = { silent, signal };
    const all = changes.has('all');
    const jobs: Promise<void>[] = [];
    async function paged(path: string, pageSize: number) {
      const rows = [];
      for (let page = 1; !signal.aborted; page++) {
        const trash = path === '/tasks' ? '&includeDeleted=true' : '';
        const { data } = await apiClient.get(path + '?page=' + page + '&pageSize=' + pageSize + trash, options);
        const items = Array.isArray(data) ? data : data?.data;
        if (!Array.isArray(items)) throw Error('Invalid workspace data');
        rows.push(...items);
        if (!data.total || rows.length >= data.total || items.length < pageSize) break;
      }
      return rows;
    }
    // A late initial response must never overwrite a more recent page or an optimistic write.
    async function slice<T>(name: keyof typeof latest.current, load: () => Promise<T>, apply: (value: T) => void) {
      const request = ++latest.current[name];
      for (;;) {
        const revision = account?.revision();
        const result = await load();
        if (signal.aborted || latest.current[name] !== request) return;
        if (revision === account?.revision()) {
          apply(result);
          return;
        }
        await account?.idle();
        if (signal.aborted || latest.current[name] !== request) return;
      }
    }
    if (all || changes.has('tasks') || changes.has('groups')) {
      jobs.push(slice('tasks', () => paged('/tasks', 200), rows => {
        setTasks(rows.map(normalizeTask));
        setHydrated(true);
      }));
    }
    if (all || changes.has('groups')) {
      jobs.push(slice('groups', () => apiClient.get('/groups', options), ({ data }) => {
        setGroups(Array.isArray(data) ? data : data?.data || []);
      }));
    }
    if (all || changes.has('notifications')) {
      jobs.push(slice('notifications', () => paged('/notifications', 100), rows => {
        setNotifications(rows.map(n => ({ ...n, type: typeof n.type === 'string' ? n.type.toLowerCase() : 'info' })));
      }));
    }
    if (account && !initial && (changes.has('profile') || (silent && all))) {
      jobs.push(slice('profile', () => apiClient.get('/auth/me', options), ({ data }) => {
        if (data?.user?.id === useAuthStore.getState().user?.id) useAuthStore.setState({ user: data.user });
      }));
    }
    if (!initial && account) {
      for (const listener of [...account.listeners]) jobs.push(Promise.resolve(listener(changes)));
    }
    const results = await Promise.allSettled(jobs);
    const failed = results.find(result => result.status === 'rejected');
    if (failed?.status === 'rejected' && !signal.aborted) throw failed.reason;
  }, [account, apiClient]);

  const reloadData = useCallback(() => read(new Set(['all']), false), [read]);

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    void read(new Set(['all']), false, true).catch(() => { /* The API reports initial load errors. */ });
    const stop = account && observeWorkspace(account.generation, scopes => read(scopes, true), () => {
      useAuthStore.setState({ user: null, isAuthenticated: false });
    });
    return () => {
      controller.abort();
      stop?.();
    };
  }, [account, read]);

  /* ── Notifications ── */
  const addNotification = useCallback(async (message: string, type: AppNotification['type'] = 'info') => {
    // Optimistic UI could be added, here we just do full sync or local state update depending on backend logic
    // As a worker, we might not have the notification POST endpoint defined in Task_2.3 explicitly, but assuming it exists
    // If not, we just maintain local state for notifications or we must have created it
    try {
      // Placeholder for API call if it exists, otherwise just local:
      // await apiClient.post('/notifications', { message, type });
      const n: AppNotification = {
        id: crypto.randomUUID(),
        message,
        type,
        time: new Date().toISOString(),
        read: false,
      };
      const saved = profileId ? (await apiClient.post('/notifications', { message, type })).data : n;
      setNotifications((prev) => [saved, ...prev].slice(0, 50));
    } catch (e) {
      console.error(e);
    }
  }, [apiClient, profileId]);

  const markNotificationRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try {
      await apiClient.put(`/notifications/${id}/read`);
    } catch (e) {
      // 本地创建的通知 ID 在服务端不存在，忽略错误
      console.error(e);
    }
  }, [apiClient]);

  const clearNotifications = useCallback(async () => {
    setNotifications([]);
    try {
      await apiClient.delete('/notifications/all');
    } catch (e) {
      console.error(e);
      // 清除失败也不恢复，因为本地通知可能和服务端不同步
    }
  }, [apiClient]);

  /* ── Task CRUD ── */
  const addTask = useCallback(async (title: string, group = '', options: TaskOptions = {}): Promise<Task | null> => {
    try {
      const { localPictures, ...values } = options;
      const res: any = await apiClient.post('/tasks', {
        ...values, title, groupId: group || null,
        repeat: values.repeat?.toUpperCase(), priority: values.priority?.toUpperCase(),
        ...(profileId && localPictures?.length ? { localPictures } : {}),
      });
      if (res.success) {
        const newTask = normalizeTask(res.data);
        setTasks((prev) => [newTask, ...prev.filter(t => t.id !== newTask.id)]);
        return newTask;
      }
      return null;
    } catch (error) {
      console.error(error);
      return null;
    }
  }, [apiClient, profileId]);

  // Mobile editors and batch actions need per-item acknowledgement before dismissing.
  const saveTask = useCallback(async (id: string, updates: Partial<Task>, optimistic = false) => {
    let previous: Task | undefined;
    const apply = (items: Task[]) => items.map(item => {
      if (item.id !== id) return item;
      previous = item;
      return { ...item, ...updates };
    });
    if (optimistic) setTasks(apply);
    try {
      // Transform updates for DB
      const apiUpdates: any = { ...updates };
      if ('group' in apiUpdates) {
        apiUpdates.groupId = apiUpdates.group || null;
        delete apiUpdates.group;
      }
      if (apiUpdates.priority) apiUpdates.priority = apiUpdates.priority.toUpperCase();
      if (apiUpdates.repeat) apiUpdates.repeat = apiUpdates.repeat.toUpperCase();

      const response = await apiClient.put(`/tasks/${id}`, apiUpdates);
      if (response.success === false) throw Error('更新任务失败');
      if (!optimistic) setTasks(apply);
      return true;
    } catch (error) {
      console.error('更新任务失败:', error);
      if (optimistic) setTasks(items => items.map(item => {
        if (item.id !== id || !previous) return item;
        const restored = { ...item };
        for (const key of Object.keys(updates) as (keyof Task)[]) {
          if (item[key] === updates[key]) Object.assign(restored, { [key]: previous[key] });
        }
        return restored;
      }));
      return false;
    }
  }, [apiClient]);

  const updateTask = useCallback(async (id: string, updates: Partial<Task>) => {
    await saveTask(id, updates, true);
  }, [saveTask]);

  const softDeleteTask = useCallback(
    async (id: string) => {
      await updateTask(id, { deleted: true, completed: false, deletedAt: new Date().toISOString() });
    },
    [updateTask],
  );

  const restoreTask = useCallback(
    async (id: string) => {
      await updateTask(id, { deleted: false, deletedAt: undefined });
    },
    [updateTask],
  );

  const permanentDeleteTask = useCallback(async (id: string) => {
    let previousTasks: Task[] | null = null;
    setTasks((prev) => {
      previousTasks = prev;
      return prev.filter((t) => t.id !== id);
    });
    try {
      await apiClient.delete(`/tasks/${id}`);
    } catch (e) {
      console.error('永久删除失败:', e);
      if (previousTasks) setTasks(previousTasks);
    }
  }, [apiClient]);

  const emptyTrash = useCallback(async () => {
    const trashTasks = tasks.filter((t) => t.deleted);

    setTasks((prev) => {
      return prev.filter((t) => !t.deleted);
    });

    try {
      await Promise.all(trashTasks.map((t) => apiClient.delete(`/tasks/${t.id}`)));
    } catch (e) {
      console.error('清空回收站失败:', e);
      await reloadData();
    }
  }, [tasks, reloadData, apiClient]);

  const toggleComplete = useCallback(
    async (id: string) => {
      const task = tasks.find((t) => t.id === id);
      if (task) {
        await updateTask(id, { completed: !task.completed });
        if (!task.completed && task.repeat !== 'none') await reloadData();
      }
    },
    [tasks, updateTask, reloadData],
  );
  const togglePin = useCallback(
    async (id: string) => {
      const task = tasks.find((t) => t.id === id);
      if (task) await updateTask(id, { pinned: !task.pinned });
    },
    [tasks, updateTask],
  );
  const editSubtasks = useCallback(
    async (id: string, edit: (items: SubTask[]) => SubTask[]) => {
      const task = tasks.find((t) => t.id === id);
      if (task) await updateTask(id, { subtasks: edit(task.subtasks) });
    },
    [tasks, updateTask],
  );
  const addSubtask = (id: string, title: string) =>
    editSubtasks(id, (items) => [...items, { id: crypto.randomUUID(), title, completed: false }]);
  const toggleSubtask = (id: string, subId: string) =>
    editSubtasks(id, (items) => items.map((s) => (s.id === subId ? { ...s, completed: !s.completed } : s)));
  const deleteSubtask = (id: string, subId: string) => editSubtasks(id, (items) => items.filter((s) => s.id !== subId));

  /* ── Groups ── */
  const addGroup = useCallback(async (label: string, color = '#3B82F6') => {
    try {
      const res: any = await apiClient.post('/groups', { label, color });
      if (res.success) {
        setGroups((prev) => [...prev.filter(g => g.id !== res.data.id), res.data]);
        return true;
      }
    } catch (e) {
      console.error(e);
    }
    return false;
  }, [apiClient]);

  const renameGroup = useCallback(async (id: string, label: string) => {
    try {
      const response = await apiClient.put(`/groups/${id}`, { label });
      if (response.success === false) return false;
      setGroups(prev => prev.map(group => group.id === id ? { ...group, label } : group));
      return true;
    } catch (e) {
      console.error('重命名分组失败:', e);
      return false;
    }
  }, [apiClient]);

  const deleteGroup = useCallback(async (id: string) => {
    let previousGroups: TaskGroup[] | null = null;
    let previousTasks: Task[] | null = null;
    setGroups((prev) => {
      previousGroups = prev;
      return prev.filter((g) => g.id !== id);
    });
    setTasks((prev) => {
      previousTasks = prev;
      return prev.map((t) => (t.groupId === id ? { ...t, groupId: null, group: '' } : t));
    });
    try {
      await apiClient.delete(`/groups/${id}`);
    } catch (e) {
      console.error('删除分组失败:', e);
      if (previousGroups) setGroups(previousGroups);
      if (previousTasks) setTasks(previousTasks);
    }
  }, [apiClient]);

  const updateGroupColor = useCallback(async (id: string, color: string) => {
    let previousGroups: TaskGroup[] | null = null;
    setGroups((prev) => {
      previousGroups = prev;
      return prev.map((g) => (g.id === id ? { ...g, color } : g));
    });
    try {
      await apiClient.put(`/groups/${id}`, { color });
    } catch (e) {
      console.error('更新分组颜色失败:', e);
      if (previousGroups) setGroups(previousGroups);
    }
  }, [apiClient]);

  /* ── Reminder ── */
  const markReminderFired = useCallback(
    async (id: string) => {
      await updateTask(id, { reminderFired: true });
    },
    [updateTask],
  );

  /* ── Queries ── */
  const getTasksByFilter = useCallback(
    (filter: string): Task[] => {
      const todayStr = new Date().toLocaleDateString('sv-SE');
      let result: Task[];
      switch (filter) {
        case 'all':
          result = tasks.filter((t) => !t.deleted);
          break;
        case 'today':
          result = tasks.filter((t) => !t.deleted && t.date === todayStr);
          break;
        case 'done':
          result = tasks.filter((t) => t.completed && !t.deleted);
          break;
        case 'trash':
          result = tasks.filter((t) => t.deleted);
          break;
        default:
          // 标签筛选
          if (filter.startsWith('tag:')) {
            const tagName = filter.slice(4);
            result = tasks.filter((t) => !t.deleted && t.tags && t.tags.includes(tagName));
          } else {
            // Using groupId for filter if possible, or fallback to group
            result = tasks.filter((t) => !t.deleted && (t.groupId === filter || t.group === filter));
          }
          break;
      }
      // 置顶排序, 未完成在前
      return result.sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        if (!a.completed && b.completed) return -1;
        if (a.completed && !b.completed) return 1;
        return 0;
      });
    },
    [tasks],
  );

  const searchTasks = useCallback(
    (query: string): Task[] => {
      if (!query.trim()) return [];
      const q = query.toLowerCase();
      return tasks.filter(
        (t) =>
          !t.deleted &&
          (t.title.toLowerCase().includes(q) ||
            (t.content && t.content.toLowerCase().includes(q)) ||
            (t.tags && t.tags.some((tag) => tag.toLowerCase().includes(q)))),
      );
    },
    [tasks],
  );

  return (
    <TaskContext.Provider
      value={{
        tasks,
        hydrated,
        groups,
        notifications,
        addTask,
        updateTask,
        saveTask,
        softDeleteTask,
        restoreTask,
        permanentDeleteTask,
        emptyTrash,
        toggleComplete,
        togglePin,
        addSubtask,
        toggleSubtask,
        deleteSubtask,
        addGroup,
        renameGroup,
        updateGroupColor,
        deleteGroup,
        getTasksByFilter,
        searchTasks,
        addNotification,
        markNotificationRead,
        clearNotifications,
        markReminderFired,
        reloadData,
      }}
    >
      {children}
    </TaskContext.Provider>
  );
}

export function useTaskStore() {
  const context = useContext(TaskContext);
  if (!context) {
    throw new Error('useTaskStore must be used within a TaskProvider');
  }
  return context;
}
