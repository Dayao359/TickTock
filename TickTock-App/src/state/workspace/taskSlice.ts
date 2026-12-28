import { t as tr } from '@/shared/i18n';
import { tasksApi } from '@/features/tasks/api/tasksApi';
import { RepeatPolicyError } from '@/features/tasks/api/workCalendar';
import { workspaceGeneration } from '@/features/local/context';
import { getTodayStr, normalizeTask } from '@/shared/lib/taskUtils';
import type { Priority, Task } from '@/shared/types';
import type { TaskSlice, WorkspaceSlice } from '@/state/workspace/types';

function generateId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function completionToggle(
  set: Parameters<WorkspaceSlice<TaskSlice>>[0],
  get: Parameters<WorkspaceSlice<TaskSlice>>[1],
): TaskSlice['toggleComplete'] {
  const pending = new Set<string>();
  return async (id, restoreAt, options) => {
    const epoch = workspaceGeneration;
    const task = get().tasks.find((item) => item.id === id);
    if (!task || pending.has(id)) return false;
    pending.add(id);
    const completed = !task.completed;
    const subtasks = options?.subtasks ?? task.subtasks.map(step => ({ ...step, completed }));
    const steps = subtasks.length || task.subtasks.length ? { subtasks } : {};
    const completedAt = completed ? restoreAt ?? new Date().toISOString() : null;
    const byCompletion = task.repeat === 'completion';
    const repeating = task.repeat !== 'none';
    const undoRepeat = options?.undoRepeat;
    const notice = (message: string, type?: 'warning') => {
      if (options?.onNotice) return options.onNotice(message);
      // Widget clicks can run without a mounted UI.
      const { showToast }: typeof import('@/shared/components/ui/Toast') = require('@/shared/components/ui/Toast');
      if (type) showToast(message, type);
      else showToast(message);
    };
    set(state => ({
      tasks: state.tasks.map(item => item.id === id ? { ...item, ...steps, completed, completedAt } : item),
    }));
    try {
      const response = await tasksApi.update(id, {
        ...steps,
        completed,
        ...((byCompletion || restoreAt) && { completedAt }),
        ...(!completed && repeating && (undoRepeat ? { undoRepeat } : { keepNextOccurrence: true })),
      });
      if (epoch !== workspaceGeneration) return false;
      if (!response.success) throw Error(tr('任务未保存'));
      if (byCompletion || (repeating && (completed || undoRepeat))) await get().reloadData();
      if (epoch !== workspaceGeneration) return false;
      const data = response.data;
      if (completed && repeating && data?.repeatCreated) options?.onCreated?.(data.repeatCreated);
      if (data?.repeatUnavailable) notice(tr('任务已完成，当前日历中没有可用的下期日期'), 'warning');
      if (data?.repeatUndo) {
        notice(data.repeatUndo === 'removed' ? tr('已撤销下一期任务')
          : undoRepeat ? tr('下一期已有变更，已保留') : tr('下一期已保留'));
      }
      return true;
    } catch (error) {
      if (epoch !== workspaceGeneration) return false;
      if (error instanceof RepeatPolicyError) {
        notice(error.message, 'warning');
      } else console.error('更新失败:', error);
      set(state => ({
        tasks: state.tasks.map(item => item.id === id && item.completed === completed
          ? { ...item, completed: task.completed, completedAt: task.completedAt,
              subtasks: item.subtasks === subtasks ? task.subtasks : item.subtasks } : item),
      }));
      return false;
    } finally {
      pending.delete(id);
    }
  };
}

export const createTaskSlice: WorkspaceSlice<TaskSlice> = (set, get) => ({
  tasks: [],

  addTask: async (title, groupId, details) => {
    const epoch = workspaceGeneration;
    try {
      const response = await tasksApi.create({
        title, groupId: groupId || null,
        ...(details && {
          ...details,
          priority: details.priority.toUpperCase() as Uppercase<Priority>,
          repeat: details.repeat?.toUpperCase() as Uppercase<Task['repeat']> | undefined,
        }),
      });
      if (epoch !== workspaceGeneration || !response.success) return null;
      const task = normalizeTask(response.data);
      set((state) => ({ tasks: [task, ...state.tasks] }));
      return task;
    } catch (error) {
      console.error('添加任务失败:', error);
      return null;
    }
  },

  updateTask: async (id, updates) => {
    const previous = get().tasks.find((task) => task.id === id);
    const optimistic = !('attachments' in updates);
    const applyUpdates = () => set((state) => ({
      tasks: state.tasks.map((task) => task.id === id ? { ...task, ...updates } : task),
    }));
    if (optimistic) applyUpdates();

    try {
      const apiUpdates: Record<string, unknown> = { ...updates };
      if ('group' in apiUpdates) {
        apiUpdates.groupId = apiUpdates.group || null;
        delete apiUpdates.group;
      }
      if (typeof apiUpdates.priority === 'string') {
        apiUpdates.priority = apiUpdates.priority.toUpperCase();
      }
      if (typeof apiUpdates.repeat === 'string') {
        apiUpdates.repeat = apiUpdates.repeat.toUpperCase();
      }
      const response = await tasksApi.update(id, apiUpdates);
      if (!response.success) throw Error(tr("任务未保存"));
      if (!optimistic) applyUpdates();
      return true;
    } catch (error) {
      console.error('更新任务失败:', error);
      if (optimistic && previous) {
        set((state) => ({
          tasks: state.tasks.map((task) => {
            if (task.id !== id) return task;
            const keys = Object.keys(updates) as (keyof Task)[];
            const rollback = keys.filter((key) => task[key] === updates[key])
              .map((key) => [key, previous[key]]);
            return { ...task, ...Object.fromEntries(rollback) };
          }),
        }));
      }
      return false;
    }
  },

  renameTask: async (id, title) => {
    const response = await tasksApi.update(id, { title });
    if (!response.success) return false;
    set(state => ({ tasks: state.tasks.map(t => t.id === id ? { ...t, title } : t) }));
    return true;
  },

  // Apply only acknowledged updates. A failed request must not roll back its siblings.
  setTasksTrashed: async (ids, deleted) => {
    const epoch = workspaceGeneration;
    const successes: string[] = [];
    const unique = [...new Set(ids)];
    for (let start = 0; start < unique.length; start += 4) {
      const batch = unique.slice(start, start + 4);
      const results = await Promise.allSettled(batch.map(id => tasksApi.update(id, { deleted })));
      if (epoch !== workspaceGeneration) break;
      const acknowledged = new Set(batch.filter((_, i) => {
        const result = results[i];
        return result.status === 'fulfilled' && result.value.success;
      }));
      successes.push(...acknowledged);
      if (acknowledged.size) {
        const deletedAt = deleted ? new Date().toISOString() : undefined;
        set(state => ({ tasks: state.tasks.map(t => acknowledged.has(t.id) ? { ...t, deleted, deletedAt } : t) }));
      }
    }
    return successes;
  },

  softDeleteTask: async (id) => {
    await get().setTasksTrashed([id], true);
  },

  restoreTask: async (id) => {
    await get().setTasksTrashed([id], false);
  },

  permanentDeleteTask: async (id) => {
    const epoch = workspaceGeneration;
    try {
      const response = await tasksApi.delete(id);
      if (!response.success || epoch !== workspaceGeneration) return false;
      set((state) => ({ tasks: state.tasks.filter((task) => task.id !== id) }));
      return true;
    } catch (error) {
      console.error('永久删除失败:', error);
      return false;
    }
  },

  toggleComplete: completionToggle(set, get),

  togglePin: async (id) => {
    const task = get().tasks.find((item) => item.id === id);
    if (!task) return;
    const pinned = !task.pinned;
    set((state) => ({
      tasks: state.tasks.map((item) => (item.id === id ? { ...item, pinned } : item)),
    }));
    try {
      await tasksApi.update(id, { pinned });
    } catch (error) {
      console.error('更新失败:', error);
      set((state) => ({
        tasks: state.tasks.map((item) => (item.id === id ? { ...item, pinned: !pinned } : item)),
      }));
    }
  },

  addSubtask: async (taskId, title) => {
    const task = get().tasks.find((item) => item.id === taskId);
    if (!task) return;
    const previousTasks = get().tasks;
    const subtask = { id: generateId(), title, completed: false };
    const subtasks = [...task.subtasks, subtask];
    set((state) => ({
      tasks: state.tasks.map((item) => (item.id === taskId ? { ...item, subtasks } : item)),
    }));
    try {
      await tasksApi.update(taskId, { subtasks });
    } catch (error) {
      console.error('添加子任务失败:', error);
      set({ tasks: previousTasks });
    }
  },

  toggleSubtask: async (taskId, subtaskId) => {
    const task = get().tasks.find((item) => item.id === taskId);
    if (!task) return;
    const previousTasks = get().tasks;
    const subtasks = task.subtasks.map((subtask) =>
      subtask.id === subtaskId ? { ...subtask, completed: !subtask.completed } : subtask,
    );
    set((state) => ({
      tasks: state.tasks.map((item) => (item.id === taskId ? { ...item, subtasks } : item)),
    }));
    try {
      await tasksApi.update(taskId, { subtasks });
    } catch (error) {
      console.error('切换子任务失败:', error);
      set({ tasks: previousTasks });
    }
  },

  deleteSubtask: async (taskId, subtaskId) => {
    const task = get().tasks.find((item) => item.id === taskId);
    if (!task) return;
    const previousTasks = get().tasks;
    const subtasks = task.subtasks.filter((subtask) => subtask.id !== subtaskId);
    set((state) => ({
      tasks: state.tasks.map((item) => (item.id === taskId ? { ...item, subtasks } : item)),
    }));
    try {
      await tasksApi.update(taskId, { subtasks });
    } catch (error) {
      console.error('删除子任务失败:', error);
      set({ tasks: previousTasks });
    }
  },

  reorderTasks: (orderedIds) => {
    const taskMap = new Map(get().tasks.map((task) => [task.id, task]));
    const reordered = orderedIds
      .map((id) => taskMap.get(id))
      .filter((task): task is Task => Boolean(task));
    const orderedSet = new Set(orderedIds);
    const remaining = get().tasks.filter((task) => !orderedSet.has(task.id));
    set({ tasks: [...reordered, ...remaining] });

    void tasksApi.update('reorder', { taskIds: orderedIds }).catch((error: unknown) => {
      console.warn('[Reorder] Backend sync failed (non-critical):', error);
    });
  },

  getTasksByFilter: (filter) => {
    const today = getTodayStr();
    let result: Task[];
    switch (filter) {
      case 'all':
        result = get().tasks.filter((task) => !task.deleted);
        break;
      case 'today':
        result = get().tasks.filter((task) => !task.deleted && task.date === today);
        break;
      case 'done':
        result = get().tasks.filter((task) => task.completed && !task.deleted);
        break;
      case 'trash':
        result = get().tasks.filter((task) => task.deleted);
        break;
      default:
        if (filter.startsWith('tag:')) {
          const tag = filter.slice(4);
          result = get().tasks.filter((task) => !task.deleted && task.tags.includes(tag));
        } else {
          result = get().tasks.filter(
            (task) => !task.deleted && (task.groupId === filter || task.group === filter),
          );
        }
    }

    return result.sort((first, second) => {
      if (first.pinned !== second.pinned) return first.pinned ? -1 : 1;
      if (first.completed !== second.completed) return first.completed ? 1 : -1;
      return 0;
    });
  },

  searchTasks: (query) => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return [];
    return get().tasks.filter(
      (task) =>
        !task.deleted &&
        (task.title.toLowerCase().includes(normalizedQuery) ||
          task.content.toLowerCase().includes(normalizedQuery) ||
          task.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery))),
    );
  },
});
