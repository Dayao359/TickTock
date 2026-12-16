import { scopedAccount } from '@/shared/config/server';
import type { Task } from '@/shared/types';
import { getTaskQuadrantKey, getVisibleTaskTags, QUADRANT_COLORS } from '@/shared/lib/matrixUtils';

type WidgetTask = Pick<Task, 'id' | 'title' | 'date' | 'deleted' | 'completed' | 'pinned' | 'priority' | 'tags' | 'groupId'>;

export function widgetOwner(state: {
  privacyAccepted: boolean; isAuthenticated: boolean; localId: string | null; user: { id?: string } | null;
}) {
  if (!state.privacyAccepted) return '';
  if (state.localId) return 'local:' + state.localId;
  return state.isAuthenticated && state.user?.id ? 'account:' + scopedAccount(state.user.id) : '';
}

// Each launcher instance filters the shared pending rows by its own view.
export function widgetRows(tasks: readonly WidgetTask[]) {
  return tasks.filter(t => !t.completed && !t.deleted)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    .map(task => ({
      id: task.id, title: task.title, date: task.date, groupId: task.groupId ?? '',
      color: QUADRANT_COLORS[getTaskQuadrantKey(task)], tags: getVisibleTaskTags(task.tags),
    }));
}

export function taskMatchesWidgetScope(task: Pick<Task, 'date' | 'groupId'>, scope: string, today: string) {
  if (scope === 'today') return task.date === today;
  if (scope === 'all') return true;
  return !!task.groupId && scope === 'group:' + task.groupId;
}
