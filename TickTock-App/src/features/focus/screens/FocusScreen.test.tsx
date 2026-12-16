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
jest.mock('@/shared/components/ui/BottomSheet', () => () => null);
jest.mock('@/shared/components/ui/AnchoredMenu', () => ({
  AnchoredMenu: ({ children }: { children: (rowHeight: number) => React.ReactNode }) => children(48),
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-worklets', () => ({}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: require('react-native').View },
  useSharedValue: (value: number) => ({ value }), useAnimatedStyle: () => ({}), useReducedMotion: () => true,
  clamp: (n: number, min: number, max: number) => Math.min(Math.max(n, min), max),
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = Object.fromEntries(['activeOffsetX', 'failOffsetY', 'maxPointers', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']
    .map(key => [key, () => pan]));
  return { Gesture: { Pan: () => pan }, GestureDetector: require('react-native').View };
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
