import type { Priority, Task } from '@/shared/types';

export type QuadrantKey = 'q1' | 'q2' | 'q3' | 'q4';

export const QUADRANT_COLORS: Record<QuadrantKey, string> = {
  q1: '#EF4444',
  q2: '#F59E0B',
  q3: '#3B82F6',
  q4: '#9CA3AF',
};

const QUADRANT_TAG_PREFIX = '_quadrant:';

const PRIORITY_TO_QUADRANT: Record<Priority, QuadrantKey> = {
  high: 'q1',
  medium: 'q2',
  low: 'q3',
  none: 'q4',
};

export const QUADRANT_TO_PRIORITY: Record<QuadrantKey, Priority> = {
  q1: 'high',
  q2: 'medium',
  q3: 'low',
  q4: 'none',
};

export function quadrantKeyForPriority(priority: Priority): QuadrantKey {
  return PRIORITY_TO_QUADRANT[priority] ?? 'q4';
}

export function getQuadrantTag(key: QuadrantKey): string {
  return `${QUADRANT_TAG_PREFIX}${key}`;
}

export function getVisibleTaskTags(tags: string[] = []): string[] {
  return tags.filter((tag) => !tag.startsWith(QUADRANT_TAG_PREFIX));
}

export function withQuadrantTag(tags: string[] = [], key: QuadrantKey): string[] {
  return [...getVisibleTaskTags(tags), getQuadrantTag(key)];
}

export function getTaskQuadrantKey(task: Pick<Task, 'priority' | 'tags'>): QuadrantKey {
  if (task.priority && task.priority !== 'none') {
    return quadrantKeyForPriority(task.priority);
  }

  const legacyTag = task.tags?.find((tag) => tag.startsWith(QUADRANT_TAG_PREFIX));
  if (legacyTag) {
    const key = legacyTag.slice(QUADRANT_TAG_PREFIX.length);
    if (key === 'q1' || key === 'q2' || key === 'q3' || key === 'q4') {
      return key;
    }
  }

  return quadrantKeyForPriority(task.priority || 'none');
}
