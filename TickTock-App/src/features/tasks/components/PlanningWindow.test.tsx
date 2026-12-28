import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { pageOffsets, pageStep, pageTransition } from '@/shared/components/navigation/swipeMotion';
import { PlanContext } from '../useDailyPlan';
import { PlanDate, PlanSection } from './PlanSection';
import { PlanningWindow } from './PlanningWindow';

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-screen-transitions', () => ({ createBoundaryComponent: (value: unknown) => value }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) }));
jest.mock('@/shared/components/ui/MotionWindow', () => ({ MotionModal: jest.requireActual('react-native').View }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: Function, ...args: unknown[]) => fn(...args) }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: jest.requireActual('react-native'),
  useSharedValue: (value: unknown) => jest.requireActual('react').useRef({ value }).current,
  useAnimatedStyle: () => ({}), useReducedMotion: () => true, cancelAnimation: jest.fn(),
  clamp: (n: number, a: number, b: number) => Math.max(a, Math.min(n, b)),
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = Object.fromEntries(['enabled', 'minDistance', 'maxPointers', 'activeOffsetX', 'failOffsetY',
    'onBegin', 'onStart', 'onUpdate', 'onEnd', 'onFinalize'].map(key => [key, () => pan]));
  const { View } = jest.requireActual('react-native');
  return { Gesture: { Pan: () => pan }, GestureDetector: View, GestureHandlerRootView: View };
});

const today = '2026-12-28';
const report = normalizeTask({ id: 'report', title: '写周报', date: '2027-01-01' });
const note = normalizeTask({ id: 'note', title: '读书笔记' });
const press = { nativeEvent: { pageX: 312, pageY: 180 } };

test('date keeps the calendar and the plan heading starts reordering without extra buttons', () => {
  const open = jest.fn(), toggleSort = jest.fn(), save = jest.fn();
  const tree = (sorting: boolean) => <PlanContext.Provider value={{ ids: ['report', 'note'], save }}>
    <PlanDate today={today} open={open} />
    <PlanSection rows={[report, note]} pick={jest.fn()} searching={false} sorting={sorting}
      toggleSort={toggleSort} release={jest.fn()} render={t => <Text>{t.title}</Text>} />
  </PlanContext.Provider>;
  const view = render(tree(false));
  expect(view.queryByLabelText('排序')).toBeNull();
  expect(view.queryByLabelText('添加任务')).toBeNull();
  fireEvent.press(view.getByLabelText('未来七天'), press);
  expect(open).toHaveBeenCalledWith({ mode: 'week', x: 312, y: 180 });
  fireEvent(view.getByLabelText('今日计划 2'), 'longPress');
  expect(toggleSort).toHaveBeenCalledTimes(1);
  view.rerender(tree(true));
  fireEvent.press(view.getByLabelText('上移 读书笔记'));
  expect(save).toHaveBeenCalledWith(['note', 'report']);
  expect(view.queryByText('排好了')).toBeNull();
  fireEvent.press(view.getByLabelText('排好了'), press);
  expect(toggleSort).toHaveBeenCalledTimes(2);
});

test('weekly modal starts tomorrow, selects Friday and reflects rescheduling without closing', () => {
  const close = jest.fn();
  const tree = (date: string) => <PlanningWindow target={{ mode: 'week', x: 312, y: 180 }}
    today={today} tasks={[{ ...report, date }, note]} close={close} lists={new Map()}
    overlay={null} card={() => ({ onPress: jest.fn(), onToggleComplete: jest.fn() })} />;
  const view = render(tree(report.date));
  expect(view.getAllByRole('tab')).toHaveLength(7);
  const friday = () => view.getByLabelText(/1月1日.*周五/);
  fireEvent.press(friday());
  expect(friday()).toHaveAccessibilityState({ selected: true });
  view.rerender(tree('2026-12-29'));
  expect(view.getByLabelText(/1月1日.*0 项到期/)).toBeTruthy();
  expect(view.getByLabelText(/12月29日.*1 项到期/)).toBeTruthy();
  expect(close).not.toHaveBeenCalled();
  fireEvent.press(view.getByLabelText('关闭'));
  expect(close).toHaveBeenCalledTimes(1);
});

test('day gestures use the main pager threshold, cancellation and nonadjacent transitions', () => {
  expect(pageStep(-0.31, 0)).toBe(0);
  expect(pageStep(-0.1, -2)).toBe(1);
  expect(pageStep(0.4, -2)).toBe(0);
  const { start, end } = pageTransition(pageOffsets(7, 0), 5);
  expect(start[5]).toBe(1);
  expect(end[5]).toBe(0);
  expect(end[0]).toBe(-1);
  expect(end.slice(1, 5)).toEqual(start.slice(1, 5));
});
