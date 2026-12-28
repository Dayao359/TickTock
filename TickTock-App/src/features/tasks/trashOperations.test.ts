import { selectWorkspace } from '@/features/local/context';
import { normalizeTask } from '@/shared/lib/taskUtils';
import type { Task } from '@/shared/types';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { canPurgeSelection, runTrashOperation } from './trashOperations';

jest.mock('@/state/workspace/useWorkspaceStore', () => ({ useWorkspaceStore: { getState: jest.fn() } }));

function deleted(id: string) {
  return normalizeTask({ id, title: id, deleted: true, deletedAt: '2026-12-27T04:51:00Z' });
}

function setup(tasks: Task[]) {
  const store = {
    tasks,
    permanentDeleteTask: jest.fn(async (_id: string) => true),
    setTasksTrashed: jest.fn(async (ids: string[], _deleted: boolean) => ids),
  };
  (useWorkspaceStore.getState as jest.Mock).mockReturnValue(store);
  return store;
}

test('purge only deletes unique selected trash rows, never a replacement, restored or unrelated record', async () => {
  const [a, b, c, d, e] = ['a', 'b', 'c', 'd', 'e'].map(deleted);
  const active = { ...deleted('active'), deleted: false };
  const store = setup([a, { ...b, title: 'changed' }, { ...c, deleted: false }, e, active]);
  expect(canPurgeSelection([a], store.tasks)).toBe(true);
  expect(canPurgeSelection([a, b], store.tasks)).toBe(false);
  expect(canPurgeSelection([], store.tasks)).toBe(false);
  expect(canPurgeSelection([a, a], store.tasks)).toBe(false);
  expect(await runTrashOperation('purge', [a, a, b, c, d, active])).toEqual(['a']);
  expect(store.permanentDeleteTask.mock.calls).toEqual([['a']]);
  expect(store.setTasksTrashed).not.toHaveBeenCalled();
});

test('ambiguous ids cannot delete an active task', async () => {
  const row = deleted('a');
  const store = setup([row, { ...row, deleted: false }]);
  expect(await runTrashOperation('purge', [row])).toEqual([]);
  expect(store.permanentDeleteTask).not.toHaveBeenCalled();
});

test('the next deletion rechecks the row, preserves partial failures and skips unselected ids', async () => {
  const rows = ['a', 'b', 'c', 'd', 'e'].map(deleted);
  const store = setup(rows);
  store.permanentDeleteTask.mockImplementationOnce(async () => {
    store.tasks = rows.map(item => item.id === 'b' ? { ...item, deleted: false } : item);
    return true;
  }).mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('network'));
  expect(await runTrashOperation('purge', rows)).toEqual(['a', 'e']);
  expect(store.permanentDeleteTask.mock.calls).toEqual([['a'], ['c'], ['d'], ['e']]);
});

test('restoration uses acknowledged ids from the selected batch only', async () => {
  const rows = ['a', 'b', 'c', 'd', 'e', 'f'].map(deleted);
  const store = setup(rows);
  store.setTasksTrashed.mockImplementationOnce(async () => {
    store.tasks = rows.filter(t => t.id !== 'e');
    return ['b', 'b', 'unselected', 'a'];
  });
  expect(await runTrashOperation('restore', rows)).toEqual(['a', 'b', 'f']);
  expect(store.setTasksTrashed.mock.calls).toEqual([[['a', 'b', 'c', 'd'], false], [['f'], false]]);
  expect(store.permanentDeleteTask).not.toHaveBeenCalled();
});

test('a pending restore cannot race a second purge', async () => {
  const rows = [deleted('a')];
  const store = setup(rows);
  const restore = runTrashOperation('restore', rows);
  expect(await runTrashOperation('purge', rows)).toEqual([]);
  expect(await restore).toEqual(['a']);
  expect(store.permanentDeleteTask).not.toHaveBeenCalled();
});

test('a workspace switch stops the operation and does not report results to the new workspace', async () => {
  const rows = [deleted('a'), deleted('b')];
  const store = setup(rows);
  store.permanentDeleteTask.mockImplementationOnce(async () => { selectWorkspace(null); return true; });
  expect(await runTrashOperation('purge', rows)).toEqual([]);
  expect(store.permanentDeleteTask.mock.calls).toEqual([['a']]);
});
