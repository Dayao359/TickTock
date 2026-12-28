import { workspaceGeneration } from '@/features/local/context';
import type { Task } from '@/shared/types';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';

// Store updates replace task objects. An id alone cannot establish that the same
// deletion is still in the trash after a restore, edit, sync or profile change.
function unchangedTrashRows(rows: Task[], current: Task[]) {
  const selected = new Map<string, Task>();
  for (const task of rows) if (task.deleted && task.id.trim()) selected.set(task.id, task);
  const valid = new Set<string>();
  for (const task of current) {
    if (!selected.has(task.id)) continue;
    // A replacement or duplicate id makes the entire id unsafe to mutate.
    if (valid.has(task.id) || selected.get(task.id) !== task) selected.delete(task.id);
    else valid.add(task.id);
  }
  return Array.from(selected.values()).filter(row => valid.has(row.id));
}

export function canPurgeSelection(rows: Task[], current: Task[]) {
  return rows.length > 0 && unchangedTrashRows(rows, current).length === rows.length;
}

const pending = new WeakSet<Task>();

export async function runTrashOperation(kind: 'restore' | 'purge', rows: Task[]): Promise<string[]> {
  const epoch = workspaceGeneration;
  const get = useWorkspaceStore.getState;
  const selected = unchangedTrashRows(rows, get().tasks).filter(row => !pending.has(row));
  const successes: string[] = [];
  // Restore in the same small batches as setTasksTrashed. Check each irreversible
  // deletion immediately before dispatch, including after an earlier request fails.
  const size = kind === 'restore' ? 4 : 1;
  selected.forEach(row => pending.add(row));
  try {
    for (let start = 0; start < selected.length; start += size) {
      if (epoch !== workspaceGeneration) return [];
      const store = get();
      const batch = unchangedTrashRows(selected.slice(start, start + size), store.tasks);
      if (!batch.length) continue;
      try {
        if (kind === 'restore') {
          const ids = batch.map(task => task.id);
          const restored = new Set(await store.setTasksTrashed(ids, false));
          successes.push(...ids.filter(id => restored.has(id)));
        } else if (kind === 'purge' && await store.permanentDeleteTask(batch[0].id)) {
          successes.push(batch[0].id);
        }
      } catch {
        // Leave rejected rows selected for a deliberate retry. Do not replay successes.
      }
    }
    return epoch === workspaceGeneration ? successes : [];
  } finally {
    selected.forEach(row => pending.delete(row));
  }
}
