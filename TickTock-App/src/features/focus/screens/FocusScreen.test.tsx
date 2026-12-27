import { fireEventAsync, render } from '@testing-library/react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { controlFocusClock, useFocusClock } from '../focusClock';
import { openTaskFocus } from '../taskFocus';
import FocusScreen from './FocusScreen';
import FocusDurationPicker from '../components/FocusDurationPicker';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('react-native-liquid-tabs', () => ({ useTabBarInset: () => 75 }));
jest.mock('@/shared/components/navigation/SwipeableTabPager', () => ({ useTabPan: () => null }));
jest.mock('@/shared/components/ui/BottomSheet', () =>
  ({ children, isOpen }: { children: React.ReactNode; isOpen: boolean }) => isOpen ? children : null);
jest.mock('@/shared/components/ui/AnchoredMenu', () => ({
  AnchoredMenu: ({ children }: { children: (rowHeight: number) => React.ReactNode }) => children(48),
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-worklets', () => ({}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: jest.requireActual('react-native'),
  useSharedValue: (value: number) => ({ value }), useAnimatedStyle: () => ({}), useReducedMotion: () => true,
  clamp: (n: number, min: number, max: number) => Math.min(Math.max(n, min), max),
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = Object.fromEntries(['activeOffsetX', 'failOffsetY', 'maxPointers', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']
    .map(key => [key, () => pan]));
  return { Gesture: { Pan: () => pan }, GestureDetector: jest.requireActual('react-native').View };
});
jest.mock('../focusClock', () => ({ ...jest.requireActual('../focusClock'), controlFocusClock: jest.fn() }));

it('opens a task in setup and starts it only after the user chooses a duration and presses Start', async () => {
  const task = normalizeTask({ id: 'task-1', title: 'Plan the week' });
  useWorkspaceStore.setState({ tasks: [task] });
  useFocusClock.setState({ ready: true, timer: null, completed: true });
  openTaskFocus(task.id);
  const screen = render(<FocusScreen />);
  expect(await screen.findByText(task.title)).toBeTruthy();
  expect(useFocusClock.getState().completed).toBe(false);
  await fireEventAsync.press(screen.getByText('倒计时'));
  await fireEventAsync.press(screen.getByText('10min'));
  const open = () => fireEventAsync.press(screen.getByLabelText('设置专注时长'), {
    currentTarget: { measureInWindow: (cb: (...bounds: number[]) => void) => cb(20, 100, 180, 100) },
  });
  await open();
  await fireEventAsync.press(screen.getByLabelText('秒数 04'));
  await fireEventAsync.press(screen.getByText('取消'));
  expect(screen.getByText('10:00')).toBeTruthy();
  await open();
  await fireEventAsync.press(screen.getByLabelText('秒数 05'));
  await fireEventAsync.press(screen.getByText('确定'));
  expect(controlFocusClock).not.toHaveBeenCalled();
  expect(screen.getByText('10:05')).toBeTruthy();
  await fireEventAsync.press(screen.getByLabelText('开始专注'));
  expect(controlFocusClock).toHaveBeenCalledWith('start', 605, task.id);
});

test('accepts one second, rejects zero duration and caps a five-hour timer at 300:00', async () => {
  const props = { anchor: { right: 220, top: 20, bottom: 90 }, close: jest.fn(), confirm: jest.fn() };
  const screen = render(<FocusDurationPicker {...props} duration={1}/>);
  await fireEventAsync.press(screen.getByLabelText('秒数 00'));
  expect(screen.getByText('确定')).toBeDisabled();
  await fireEventAsync.press(screen.getByLabelText('秒数 01'));
  await fireEventAsync.press(screen.getByText('确定'));
  expect(props.confirm).toHaveBeenCalledWith(1);
  screen.unmount();
  const upper = render(<FocusDurationPicker {...props} duration={18000}/>);
  expect(upper.queryByLabelText('秒数 01')).toBeNull();
  await fireEventAsync.press(upper.getByText('确定'));
  expect(props.confirm).toHaveBeenLastCalledWith(18000);
});

it('preserves the task while changing modes and shows each mode’s controls', async () => {
  const task = normalizeTask({ id: 'task-2', title: 'Read' });
  useWorkspaceStore.setState({ tasks: [task] });
  useFocusClock.setState({ ...useFocusClock.getInitialState(), ready: true });
  openTaskFocus(task.id);
  const screen = render(<FocusScreen />);
  expect(await screen.findByText('Read')).toBeTruthy();
  expect(screen.getByText('第 1 / 4 轮')).toBeTruthy();
  await fireEventAsync.press(screen.getByText('正计时'));
  expect(screen.getByText('00:00')).toBeTruthy();
  expect(screen.queryByLabelText('设置专注时长')).toBeNull();
  await fireEventAsync.press(screen.getByLabelText('开始专注'));
  expect(controlFocusClock).toHaveBeenLastCalledWith('start', 0, task.id);
  await fireEventAsync.press(screen.getByText('倒计时'));
  expect(screen.getByText('45:00')).toBeTruthy();
  await fireEventAsync.press(screen.getByText('番茄钟'));
  expect(screen.getByText('专注 25 分钟 · 短休 5 分钟')).toBeTruthy();
});

it('keeps wheel edits local until confirmed and clamps the long-break interval', async () => {
  useFocusClock.setState({ ...useFocusClock.getInitialState(), ready: true });
  const screen = render(<FocusScreen />);
  const open = () => fireEventAsync.press(screen.getByText('专注 25 分钟 · 短休 5 分钟'));
  const step = (label: string, actionName: string) =>
    fireEventAsync(screen.getByLabelText(label), 'accessibilityAction', { nativeEvent: { actionName } });
  await open();
  await step('专注时长（分钟）', 'increment');
  await fireEventAsync.press(screen.getByText('取消'));
  await open();
  expect(screen.getByLabelText('专注时长（分钟）').props.accessibilityValue.now).toBe(25);
  await step('专注时长（分钟）', 'decrement');
  await step('短休息（分钟）', 'increment');
  await step('长休息（分钟）', 'increment');
  for (let i = 0; i < 4; i++) await step('每几轮长休息', 'decrement');
  await fireEventAsync.press(screen.getByText('确定'));
  expect(useFocusClock.getState().options).toMatchObject({ work: 24, short: 6, long: 16, rounds: 1 });
  expect(screen.getByText('24:00')).toBeTruthy();
});

it('expands one list at a time, hides inactive tasks, and restores the linked list', async () => {
  useWorkspaceStore.setState({
    defaultListName: 'Inbox',
    groups: [{ id: 'books', label: 'Books', color: '#888' }],
    tasks: [
      normalizeTask({ id: 'first', title: 'Review' }),
      normalizeTask({ id: 'second', title: 'Novel', groupId: 'books' }),
      normalizeTask({ id: 'third', title: 'Done', groupId: 'books', completed: true }),
      normalizeTask({ id: 'fourth', title: 'Removed', groupId: 'books', deleted: true }),
    ],
  });
  useFocusClock.setState({ ...useFocusClock.getInitialState(), ready: true });
  const screen = render(<FocusScreen />);
  const tap = (label: string) => fireEventAsync.press(screen.getByText(label));
  await tap('选择关联任务（可选）');
  expect(screen.queryByText('Novel')).toBeNull();
  await tap('Inbox');
  expect(screen.getByText('Review')).toBeTruthy();
  await tap('Books');
  for (const text of ['Review', 'Done', 'Removed']) expect(screen.queryByText(text)).toBeNull();
  await tap('Novel');
  await tap('Novel');
  expect(screen.getAllByText('Novel')).toHaveLength(2);
  await tap('不关联任务');
  expect(screen.getByText('选择关联任务（可选）')).toBeTruthy();
});
