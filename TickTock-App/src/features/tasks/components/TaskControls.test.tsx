import { act, renderHook } from '@testing-library/react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { showToast } from '@/shared/components/ui/Toast';
import { selectWorkspace } from '@/features/local/context';
import { useTaskControls } from './TaskControls';

jest.mock('expo-router', () => ({ useFocusEffect: jest.requireActual('react').useEffect }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('./TaskActionDialog', () => () => null);
jest.mock('@/features/focus/taskFocus', () => ({ openTaskFocus: jest.fn() }));

const rows = ['a', 'b', 'c'].map(id => normalizeTask({ id, title: id }));
const open = () => renderHook(({ items }: { items: typeof rows }) => useTaskControls({ rows: items, active: true }), {
  initialProps: { items: rows },
});

test('deselecting the final task leaves selection and restores regular card actions', () => {
  const { result } = open();
  act(() => result.current.card(rows[0]).menu?.onAction('batch'));
  expect(result.current.selected).toEqual(new Set(['a']));
  act(() => result.current.card(rows[0]).onPress('a', null));
  expect(result.current.selected).toBeUndefined();
  expect(result.current.swipeBack).toBeUndefined();
});

test('a section deselect only exits when nothing is selected elsewhere', () => {
  const { result } = open();
  act(() => result.current.start(rows[0]));
  act(() => result.current.pick(rows));
  act(() => result.current.pick(rows.slice(1)));
  expect(result.current.selected).toEqual(new Set(['a']));
  act(() => result.current.pick(rows.slice(0, 1)));
  expect(result.current.selected).toBeUndefined();
});

test('swipe back exits selection without changing tasks', () => {
  const { result } = open();
  for (const task of rows) {
    act(() => result.current.start(task));
    expect(result.current.swipeBack).toBeDefined();
    act(() => result.current.swipeBack?.());
    expect(result.current.selected).toBeUndefined();
  }
});

test('selected tasks that leave the current view cannot leave an empty selection behind', () => {
  const { result, rerender } = open();
  act(() => result.current.start(rows[0]));
  rerender({ items: rows.slice(1) });
  expect(result.current.selected).toBeUndefined();
});

test.each([false, true])('ordinary holds omit completion and rescheduling (completed = %s)', completed => {
  const { result } = open();
  const menu = result.current.card({ ...rows[0], completed }).menu!;
  expect(menu.items.map(item => item.title)).toEqual(['多选', '删除']);
});

test('only plan rows offer reorder and only selected rows can run bulk actions', () => {
  const { result } = open();
  const sort = jest.fn();
  const planned = result.current.card(rows[0], sort).menu!;
  expect(planned.items.map(item => item.title)).toEqual(['排序', '多选', '删除']);
  planned.onAction('sort');
  expect(sort).toHaveBeenCalledTimes(1);
  act(() => planned.onAction('batch'));
  expect(result.current.card(rows[1]).menu).toBeUndefined();
  const batch = result.current.card(rows[0], sort).menu!;
  expect(batch.items.map(item => item.title)).toEqual(['完成', '改期', '退出多选', '删除']);
  act(() => batch.onAction('exit'));
  expect(result.current.selected).toBeUndefined();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

describe('saving changes while the user keeps interacting', () => {
  const original = useWorkspaceStore.getState();
  afterEach(() => {
    useWorkspaceStore.setState(original);
    jest.clearAllMocks();
  });

  test('taps on different rows start immediately, but the same pending row only writes once', async () => {
    const first = deferred<boolean>();
    const toggleComplete = jest.fn(async (_id: string) => true).mockReturnValueOnce(first.promise);
    useWorkspaceStore.setState({ tasks: rows, toggleComplete });
    const retain = jest.fn();
    const { result } = renderHook(() => useTaskControls({ active: true, rows, retain }));
    await act(async () => {
      for (const row of [rows[0], rows[0], rows[1]]) result.current.card(row).onToggleComplete();
    });
    expect(toggleComplete.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
    expect(retain.mock.calls).toEqual([['a'], ['b']]);
    await act(async () => first.resolve(true));
    expect(result.current.blocked).toBe(false);
  });

  test('a repeat refresh waits for previous tasks and cannot swallow later taps', async () => {
    const tasks = [rows[0], { ...rows[1], repeat: 'daily' as const }, rows[2]];
    const first = deferred<boolean>(), repeat = deferred<boolean>();
    const toggleComplete = jest.fn(async (_id: string) => true)
      .mockReturnValueOnce(first.promise).mockReturnValueOnce(repeat.promise);
    useWorkspaceStore.setState({ tasks, toggleComplete });
    const { result } = renderHook(() => useTaskControls({ active: true, rows: tasks }));
    act(() => tasks.forEach(t => result.current.card(t).onToggleComplete()));
    expect(toggleComplete.mock.calls.map(([id]) => id)).toEqual(['a']);
    await act(async () => first.resolve(false));
    expect(toggleComplete.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
    await act(async () => repeat.resolve(true));
    expect(toggleComplete.mock.calls.map(([id]) => id)).toEqual(['a', 'b', 'c']);
    expect(result.current.blocked).toBe(false);
  });

  test('a queued toggle cannot write into a new workspace', async () => {
    const tasks = [{ ...rows[0], repeat: 'weekly' as const }, rows[1]];
    const first = deferred<boolean>();
    const toggleComplete = jest.fn(() => first.promise);
    useWorkspaceStore.setState({ tasks, toggleComplete });
    const { result } = renderHook(() => useTaskControls({ active: true, rows: tasks }));
    act(() => tasks.forEach(t => result.current.card(t).onToggleComplete()));
    selectWorkspace(null);
    await act(async () => first.resolve(true));
    expect(toggleComplete).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  test.each([true, false])('a late restore failure cannot reopen multi-select (returned before result = %s)', async returned => {
    const tasks = rows.map(t => ({ ...t, deleted: true }));
    const restore = deferred<string[]>();
    const setTasksTrashed = jest.fn(() => restore.promise);
    useWorkspaceStore.setState({ tasks, setTasksTrashed });
    const { result, rerender } = renderHook(({ active }: { active: boolean }) => useTaskControls({ rows: tasks, active, trash: true }),
      { initialProps: { active: true } });
    act(() => result.current.start(tasks[0]));
    act(() => result.current.pick([tasks[1]]));
    act(() => result.current.card(tasks[0]).menu?.onAction('restore'));
    expect(setTasksTrashed).toHaveBeenCalledWith(['a', 'b'], false);
    rerender({ active: false });
    if (returned) rerender({ active: true });
    await act(async () => restore.resolve(['a']));
    if (!returned) rerender({ active: true });
    expect(result.current.selected).toBeUndefined();
    expect(result.current.blocked).toBe(false);
    expect(showToast).not.toHaveBeenCalled();
  });

  test('a failed batch keeps only failed submitted tasks selected while staying on this screen', async () => {
    const tasks = [rows[0], rows[1], { ...rows[2], completed: true }];
    const toggleComplete = jest.fn(async (id: string) => id === 'a');
    useWorkspaceStore.setState({ tasks, toggleComplete });
    const { result } = renderHook(() => useTaskControls({ active: true, rows: tasks }));
    act(() => result.current.start(tasks[0]));
    act(() => result.current.pick(tasks));
    const menu = result.current.card(tasks[0]).menu!;
    expect(menu.items.map(item => item.title)).toEqual(['完成 2', '改期 2', '退出多选', '删除']);
    await act(async () => menu.onAction('toggle'));
    expect(toggleComplete.mock.calls.map(([id]) => id)).toEqual(['a', 'b']);
    expect(result.current.selected).toEqual(new Set(['b']));
  });
});
