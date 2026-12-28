import React from 'react';
import { View } from 'react-native';
import { act, fireEventAsync, render } from '@testing-library/react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import type { BatchEditor } from '@/features/ai/batchEditor';
import { groupsApi } from '../api/groupsApi';
import { tasksApi } from '../api/tasksApi';
import TaskInputDialog, { TaskInputHost, type TaskInput } from './TaskInputDialog';
import { TaskOverlayOpen } from './taskBack';

jest.mock('expo-router', () => ({ usePathname: () => '/tasks', useRouter: () => ({}) }));
jest.mock('../api/groupsApi', () => ({ groupsApi: { create: jest.fn() } }));
jest.mock('../api/tasksApi', () => ({ tasksApi: { create: jest.fn() } }));
jest.mock('../api/workCalendar', () => ({ assertScheduleSupported: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/shared/components/ui/CalendarPicker', () => () => null);
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: jest.requireActual('react-native').View },
  useSharedValue: (value: number) => ({ value }), useAnimatedStyle: () => ({}),
  useReducedMotion: () => true, cancelAnimation: jest.fn(), Easing: { in: jest.fn() },
  withTiming: (value: number, _: unknown, done: (finished: boolean) => void) => { done(true); return value; },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: () => void) => fn() }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/shared/components/ui/AnchoredMenu', () => ({
  MenuHost: ({ children }: { children: React.ReactNode }) => children,
  AnchoredMenu: ({ children }: { children: (height: number) => React.ReactNode }) => children(48),
}));
jest.mock('@/shared/components/ui/KeyboardSafeScrollView', () => jest.requireActual('react-native').ScrollView);
jest.mock('@/shared/components/ui/EditorExpansion', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('@/shared/lib/imagePicker', () => ({}));
jest.mock('@/features/local/WorkspaceImage', () => () => null);
jest.mock('@/features/focus/components/TaskFocusDetails', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: jest.requireActual('react-native').View,
}));

const group = { id: 'actual-id', label: '出游', color: '#123456' };
const task = normalizeTask({ id: 'actual-task', groupId: group.id, title: '订票', date: '2099-01-06', priority: 'high' });
const open = (action: TaskInput, options: Partial<BatchEditor> = {}) => {
  const onSaved = jest.fn();
  const onClose = jest.fn();
  const batch = { header: () => null, canSave: () => true, onSaved, ...options };
  const screen = render(<TaskInputDialog inline action={action} onClose={onClose} batch={batch} />);
  return { screen, onSaved, onClose };
};

beforeAll(() => {
  jest.spyOn(View.prototype, 'measure').mockImplementation(cb => cb(0, 0, 200, 48, 20, 100));
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_, cb) => cb(0, 0, 300, 400));
});
afterAll(() => jest.restoreAllMocks());
beforeEach(() => {
  jest.clearAllMocks();
  useWorkspaceStore.setState({ tasks: [], groups: [group], defaultListName: '收件箱' });
});

test('the host suspends underlying task back handlers only while AI covers the page', () => {
  function Page() {
    const covered = React.useContext(TaskOverlayOpen);
    return <View testID={covered ? 'covered' : 'ready'} />;
  }
  const host = (open: boolean) => <TaskInputHost overlayOpen={open}><Page /></TaskInputHost>;
  const ui = render(host(false));
  expect(ui.getByTestId('ready')).toBeTruthy();
  ui.rerender(host(true));
  expect(ui.getByTestId('covered')).toBeTruthy();
  ui.rerender(host(false));
  expect(ui.getByTestId('ready')).toBeTruthy();
});

test('duplicate names stay editable and only the successful server response advances the batch', async () => {
  const { screen, onSaved, onClose } = open({ kind: 'createList', title: group.label });
  await fireEventAsync.press(screen.getByText('创建'));
  expect(groupsApi.create).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
  const created = { ...group, label: '旅行', id: 'real-42' };
  jest.mocked(groupsApi.create).mockResolvedValueOnce({ success: true, data: created });
  await fireEventAsync.changeText(screen.getByLabelText('清单名称'), created.label);
  await fireEventAsync.press(screen.getByText('创建'));
  expect(onSaved).toHaveBeenCalledWith({ title: created.label, groupId: created.id });
  expect(onClose).not.toHaveBeenCalled();
  expect(useWorkspaceStore.getState().groups).toContainEqual(created);
});

test('cancel never signals save', async () => {
  const { screen, onSaved, onClose } = open({ kind: 'createList', title: '旅行' });
  await fireEventAsync.press(screen.getByText('取消'));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onSaved).not.toHaveBeenCalled();
});

test('a skipped or stale dependency requires a deliberate list choice', async () => {
  const { screen, onSaved, onClose } = open({ kind: 'createTask', title: task.title }, { requireGroup: true });
  expect(screen.getByLabelText('所属清单')).toHaveAccessibilityValue({ text: '请选择清单' });
  await fireEventAsync.press(screen.getByText('创建任务'));
  expect(tasksApi.create).not.toHaveBeenCalled();
  await fireEventAsync.press(screen.getByLabelText('所属清单'));
  await fireEventAsync.press(screen.getByRole('radio', { name: group.label }));
  act(() => useWorkspaceStore.setState({ groups: [] }));
  await fireEventAsync.press(screen.getByText('创建任务'));
  expect(tasksApi.create).not.toHaveBeenCalled();
  act(() => useWorkspaceStore.setState({ groups: [group] }));
  jest.mocked(tasksApi.create).mockResolvedValueOnce({ success: true, data: task });
  await fireEventAsync.press(screen.getByText('创建任务'));
  expect(tasksApi.create).toHaveBeenCalledWith(expect.objectContaining({ groupId: group.id }));
  expect(onSaved).toHaveBeenCalledWith({ groupId: group.id, title: task.title, date: task.date, priority: 'high', time: '' });
  expect(onClose).not.toHaveBeenCalled();
});

test('permissions are checked before writing and retries cannot duplicate an accepted task', async () => {
  const canSave = jest.fn().mockReturnValueOnce(false).mockReturnValue(true);
  const { screen, onSaved } = open({ kind: 'createTask', title: task.title }, { groupId: group.id, canSave });
  await fireEventAsync.press(screen.getByText('创建任务'));
  expect(tasksApi.create).not.toHaveBeenCalled();
  jest.mocked(tasksApi.create).mockResolvedValueOnce({ success: false, data: task }).mockResolvedValueOnce({ success: true, data: task });
  await fireEventAsync.press(screen.getByText('创建任务'));
  expect(onSaved).not.toHaveBeenCalled();
  await fireEventAsync.press(screen.getByText('创建任务'));
  await fireEventAsync.press(screen.getByText('创建任务'));
  expect(tasksApi.create).toHaveBeenCalledTimes(2);
  expect(onSaved).toHaveBeenCalledTimes(1);
});

test('full editing shares the selected list, writes attached details once and reports the final task', async () => {
  const { screen, onSaved, onClose } = open({ kind: 'createTask', title: '预订', date: task.date }, { groupId: group.id });
  const host = screen.UNSAFE_getAllByType(View).find(v => v.props.accessibilityViewIsModal && v.props.onLayout);
  await fireEventAsync(host!, 'layout', { nativeEvent: { layout: { width: 360, height: 640 } } });
  await fireEventAsync.press(screen.getByText('完整编辑'));
  await fireEventAsync.changeText(screen.getByPlaceholderText('任务标题'), task.title);
  await fireEventAsync.changeText(screen.getByPlaceholderText('添加描述...'), '提前选座');
  jest.mocked(tasksApi.create).mockResolvedValueOnce({ success: true, data: task });
  await fireEventAsync.press(screen.getByLabelText('创建任务'));
  expect(tasksApi.create).toHaveBeenCalledTimes(1);
  expect(tasksApi.create).toHaveBeenCalledWith(expect.objectContaining({ groupId: group.id, title: task.title, content: '提前选座' }));
  expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ groupId: group.id, title: task.title }));
  expect(onClose).not.toHaveBeenCalled();
});
