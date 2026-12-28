import type { GlassActionsProps } from '@/shared/components/ui/glassActionTypes';
import type { ComponentProps } from 'react';
import { fireEvent, fireEventAsync, render, within } from '@testing-library/react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import type TaskActionDialog from '@/features/tasks/components/TaskActionDialog';
import TrashSection from '@/features/tasks/screens/TrashSection';
import { useViewState } from '@/shared/lib/workspaceResume';
import TrashRoute from '../../../../app/(workspace)/trash';

const mockDismissTo = jest.fn();
jest.mock('@/shared/components/ui/GlassActions', () => ({
  GlassActions: ({ ref, items, onAction }: GlassActionsProps<string>) => {
    const React = jest.requireActual('react');
    const { Text } = jest.requireActual('react-native');
    const [open, show] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ open: () => show(true) }));
    return open ? items.map(item => <Text key={item.id} accessibilityLabel={item.title}
      onPress={() => { show(false); onAction(item.id); }}>{item.title}</Text>) : null;
  },
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ dismissTo: mockDismissTo }),
  useFocusEffect: jest.requireActual('react').useEffect,
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native-screen-transitions', () => ({ createBoundaryComponent: (value: unknown) => value }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: jest.requireActual('react-native').View }, useReducedMotion: () => true,
  useSharedValue: (value: number) => ({ value }), useAnimatedStyle: () => ({}),
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/features/focus/taskFocus', () => ({ openTaskFocus: jest.fn() }));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/features/tasks/components/TaskActionDialog', () => function MockTaskActionDialog({
  request, onClose, onAction,
}: ComponentProps<typeof TaskActionDialog>) {
  if (!request) return null;
  const { Text, View } = jest.requireActual('react-native');
  if (request.kind !== 'purge') return <Text testID="trash-dialog">{request.kind}</Text>;
  const { tasks } = request;
  return <View testID="trash-dialog">
    <Text>{tasks.map(task => task.title).join('、')}</Text>
    <Text onPress={onClose}>取消</Text>
    <Text onPress={() => { onClose(); onAction({ kind: 'purge', tasks }); }}>确认永久删除</Text>
  </View>;
});

const restore = jest.fn(async (ids: string[]) => ids);
const purge = jest.fn().mockResolvedValue(true);
const toggle = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  const tasks = [
    normalizeTask({ id: 'a', title: '仍在清单中' }),
    normalizeTask({ id: 'b', title: '完成后删除', completed: true, deleted: true }),
    normalizeTask({ id: 'c', title: '删除前未完成', tags: ['weekly'], deleted: true }),
    normalizeTask({ id: 'd', title: '另一项周报', tags: ['weekly'], deleted: true }),
  ];
  useWorkspaceStore.setState({ tasks, setTasksTrashed: restore, permanentDeleteTask: purge, toggleComplete: toggle });
});

function renderTrash() {
  const ui = render(<TrashSection active deleted={useWorkspaceStore.getState().tasks.filter(task => task.deleted)}
    lists={new Map()} bottom={94} refreshing={false} onRefresh={jest.fn()} />);
  const press = (label: string) => fireEventAsync.press(ui.getByLabelText(label), { currentTarget: null, stopPropagation: jest.fn() });
  const hold = (title: string) => fireEvent(ui.getByLabelText(title), 'longPress', { nativeEvent: { pageX: 80, pageY: 280 } });
  async function choose(title: string, action: string) {
    hold(title);
    await press(action);
  }
  return { ...ui, press, hold, choose };
}

function expectNoChanges() {
  expect(restore).not.toHaveBeenCalled();
  expect(toggle).not.toHaveBeenCalled();
  expect(purge).not.toHaveBeenCalled();
}

test('the old trash route switches the task pager and dismisses itself', () => {
  useViewState.setState({ filter: 'lists', listId: 'a' });
  render(<TrashRoute />);
  expect(useViewState.getState()).toMatchObject({ filter: 'trash', listId: 'a' });
  expect(mockDismissTo).toHaveBeenCalledWith('/tasks');
});

test('card taps do not open a dialog or change tasks', async () => {
  const ui = renderTrash();
  expect(ui.queryByText('仍在清单中')).toBeNull();
  await ui.press('完成后删除');
  expect(ui.queryByTestId('trash-dialog')).toBeNull();
  expect(ui.queryByLabelText('永久删除')).toBeNull();
  expect(ui.queryByLabelText('退出多选')).toBeNull();
  expectNoChanges();
});

test('restoring a completed task leaves its completion state intact', async () => {
  const ui = renderTrash();
  await ui.press('恢复 完成后删除');
  expect(restore.mock.calls).toEqual([[['b'], false]]);
  expect(toggle).not.toHaveBeenCalled();
});

test('choosing multi-select selects one row, the left control toggles selection and exit leaves the trash untouched', async () => {
  const ui = renderTrash();
  expect(ui.queryByText('清空回收站')).toBeNull();
  await ui.choose('完成后删除', '多选');
  expect(ui.queryByText('清空回收站')).toBeNull();
  expect(ui.getByLabelText('搜索回收站中的任务')).toBeTruthy();
  expect(ui.getByLabelText('选择 完成后删除')).toBeChecked();
  expect(ui.getByLabelText('选择 删除前未完成')).not.toBeChecked();
  await ui.press('选择 删除前未完成');
  expect(ui.getByLabelText('选择 删除前未完成')).toBeChecked();
  await ui.choose('完成后删除', '退出多选');
  expect(ui.getByLabelText('搜索回收站中的任务')).toBeTruthy();
  expect(ui.queryByTestId('trash-dialog')).toBeNull();
  expectNoChanges();
});

test('holding the restore arrow opens the menu without restoring the task', () => {
  const ui = renderTrash();
  ui.hold('恢复 完成后删除');
  expect(ui.queryByLabelText('选择 完成后删除')).toBeNull();
  expect(ui.getAllByText(/^(多选|恢复|永久删除)$/).map(node => node.props.children)).toEqual(['恢复', '多选', '永久删除']);
  expectNoChanges();
});

test('trash keeps the search field and a checked circle without inline commands', async () => {
  const ui = renderTrash();
  await ui.choose('完成后删除', '多选');
  expect(ui.queryByText(/^(取消|全选|恢复|永久删除)$/)).toBeNull();
  expect(ui.getByRole('checkbox', { name: '全选' })).not.toBeChecked();
  await ui.press('全选');
  expect(ui.queryByText(/^(取消|全选|恢复|永久删除)$/)).toBeNull();
  expect(ui.getByRole('checkbox', { name: '取消全选' })).toBeChecked();
  expect(ui.getAllByRole('checkbox', { checked: true, name: /^选择 / })).toHaveLength(3);
  await ui.choose('完成后删除', '退出多选');
  expect(ui.getByLabelText('搜索回收站中的任务')).toBeTruthy();
  expectNoChanges();
});

test('deleting all trashed tasks requires explicit selection and confirmation', async () => {
  const ui = renderTrash();
  await ui.choose('完成后删除', '多选');
  await ui.press('全选');
  expect(ui.queryByText('清空回收站')).toBeNull();
  await ui.choose('完成后删除', '永久删除');
  expect(ui.getByText('完成后删除、删除前未完成、另一项周报')).toBeTruthy();
  expectNoChanges();
  await fireEventAsync.press(ui.getByText('确认永久删除'));
  expect(purge.mock.calls).toEqual([['b'], ['c'], ['d']]);
  expect(ui.queryByLabelText('退出多选')).toBeNull();
});

test('batch restore uses only checked rows, without toggling completion', async () => {
  const ui = renderTrash();
  await ui.choose('完成后删除', '多选');
  await ui.press('删除前未完成');
  await ui.choose('完成后删除', '恢复');
  expect(restore.mock.calls).toEqual([[['b', 'c'], false]]);
  expect(toggle).not.toHaveBeenCalled();
  expect(purge).not.toHaveBeenCalled();
  expect(ui.queryByLabelText('退出多选')).toBeNull();
});

test('select all covers only filtered results and cancelling the confirmation keeps that selection', async () => {
  const ui = renderTrash();
  fireEvent.changeText(ui.getByLabelText('搜索回收站中的任务'), 'WEEKLY');
  expect(ui.getByText('删除前未完成')).toBeTruthy();
  expect(ui.queryByText('完成后删除')).toBeNull();
  expect(ui.queryByText('清空回收站')).toBeNull();
  await ui.choose('删除前未完成', '多选');
  await ui.press('全选');
  await ui.choose('删除前未完成', '永久删除');
  expect(ui.getByText('删除前未完成、另一项周报')).toBeTruthy();
  expectNoChanges();
  await fireEventAsync.press(within(ui.getByTestId('trash-dialog')).getByText('取消'));
  expect(ui.queryByTestId('trash-dialog')).toBeNull();
  expect(ui.getByLabelText('取消全选')).toBeTruthy();
  expectNoChanges();
  await ui.choose('删除前未完成', '永久删除');
  await fireEventAsync.press(ui.getByText('确认永久删除'));
  expect(purge.mock.calls).toEqual([['c'], ['d']]);
  expect(restore).not.toHaveBeenCalled();
  expect(ui.getByLabelText('搜索回收站中的任务')).toHaveDisplayValue('WEEKLY');
});

test('deselecting all exits without requesting a purge', async () => {
  const ui = renderTrash();
  await ui.choose('完成后删除', '多选');
  await ui.press('全选');
  await ui.press('取消全选');
  expect(ui.queryByLabelText('永久删除')).toBeNull();
  expect(ui.queryByTestId('trash-dialog')).toBeNull();
  expectNoChanges();
});

test('a partial purge leaves only failed rows selected for another confirmation', async () => {
  purge.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const ui = renderTrash();
  await ui.choose('完成后删除', '多选');
  await ui.press('删除前未完成');
  await ui.choose('删除前未完成', '永久删除');
  await fireEventAsync.press(ui.getByText('确认永久删除'));
  expect(ui.getByLabelText('选择 完成后删除')).not.toBeChecked();
  expect(ui.getByLabelText('选择 删除前未完成')).toBeChecked();
  await ui.choose('删除前未完成', '永久删除');
  expect(purge.mock.calls).toEqual([['b'], ['c']]);
  await fireEventAsync.press(ui.getByText('确认永久删除'));
  expect(purge.mock.calls).toEqual([['b'], ['c'], ['c']]);
});
