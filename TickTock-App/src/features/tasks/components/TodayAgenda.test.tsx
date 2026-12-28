import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useReducedMotion, withTiming } from 'react-native-reanimated';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { selectWorkspace } from '@/features/local/context';
import TodayAgenda from './TodayAgenda';

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
// Isolate section transitions from the per-row completion animation and its own layout events.
jest.mock('./AgendaCompletion', () => ({ CompletionSlot: ({ children }: { children: React.ReactNode }) => children }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: jest.requireActual('react-native').View },
  Easing: { bezier: jest.fn() },
  useReducedMotion: jest.fn(() => false),
  useSharedValue: (value: number) => jest.requireActual('react').useRef({ value }).current,
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: jest.fn((target: number) => target),
}));

// A UI-thread finish can be queued before the next press but reach JS after it.
const mockPending: (() => void)[] = [];
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => mockPending.push(() => fn(...args)),
}));

const sections = {
  overdue: [normalizeTask({ id: 'a', title: '退书' })],
  today: [normalizeTask({ id: 'b', title: '开会' })],
  future: [normalizeTask({ id: 'c', title: '出差' })],
  done: [normalizeTask({ id: 'd', title: '浇花', completed: true })],
};
const allRows = { includeHiddenElements: true };
function agenda(searching = false, revealId?: string) {
  return <TodayAgenda sections={sections} searching={searching} revealId={revealId}
    onRevealed={jest.fn()} scroll={{ current: null }} release={jest.fn()}
    renderTask={task => <Text>{task.title}</Text>} />;
}

function measure(title: string, height = 80) {
  fireEvent(screen.getByText(title, allRows), 'layout', { nativeEvent: { layout: { width: 320, height } } });
}

function completeCollapse() {
  const close = jest.mocked(withTiming).mock.calls.find(([target, , done]) => target === 0 && done);
  expect(close).toBeDefined();
  act(() => close?.[2]?.(true));
  expect(mockPending.length).toBeGreaterThan(0);
}

function flushPending() {
  act(() => { mockPending.splice(0).forEach(run => run()); });
}

beforeEach(() => {
  selectWorkspace(null);
  jest.clearAllMocks();
  jest.mocked(useReducedMotion).mockReturnValue(false);
  mockPending.length = 0;
});

test('overdue and today start expanded while future is initially unmounted', () => {
  render(agenda());
  expect(screen.getByRole('button', { name: '逾期 1', expanded: true })).toBeTruthy();
  expect(screen.getByRole('button', { name: '今天 1', expanded: true })).toBeTruthy();
  expect(screen.getByRole('button', { name: '未来 1', expanded: false })).toBeTruthy();
  expect(screen.getByText('退书')).toBeTruthy();
  expect(screen.getByText('开会')).toBeTruthy();
  expect(screen.queryByText('出差', allRows)).toBeNull();
  expect(screen.getByRole('button', { name: '今日完成 1', expanded: false })).toBeTruthy();
  expect(screen.queryByText('浇花', allRows)).toBeNull();
});

test('temporary search expansion restores explicit choices even when an empty section was hidden', () => {
  const view = render(agenda());
  fireEvent.press(screen.getByLabelText('今天 1'));
  fireEvent.press(screen.getByLabelText('今日完成 1'));
  view.rerender(agenda(true));
  expect(screen.getByText('开会')).toBeTruthy();
  expect(screen.getByText('出差')).toBeTruthy();
  view.rerender(<TodayAgenda {...agenda().props} sections={{ ...sections, today: [] }} />);
  expect(screen.queryByLabelText('今天 1')).toBeNull();
  view.rerender(agenda());
  expect(screen.getByRole('button', { name: '今天 1', expanded: false })).toBeTruthy();
  expect(screen.getByRole('button', { name: '未来 1', expanded: false })).toBeTruthy();
  expect(screen.getByRole('button', { name: '今日完成 1', expanded: true })).toBeTruthy();
});

test('selects only the visible group, including completed rows and excluding in-flight exits', () => {
  const choose = jest.fn();
  const rows = { ...sections, today: [...sections.today, normalizeTask({ id: 'exit', completed: true })] };
  render(<TodayAgenda {...agenda().props} sections={rows} selected={new Set(['b'])} onSelectGroup={choose} />);
  expect(screen.queryByText('全选')).toBeNull();
  expect(screen.getByRole('checkbox', { name: '取消全选 今天' })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: '全选 今日完成' })).not.toBeChecked();
  fireEvent.press(screen.getByLabelText('取消全选 今天'));
  expect(choose).toHaveBeenLastCalledWith(sections.today);
  fireEvent.press(screen.getByLabelText('全选 今日完成'));
  expect(choose).toHaveBeenLastCalledWith(sections.done);
  expect(screen.getByText('浇花')).toBeTruthy();
});

test('first expansion waits for measured content and clips rows without fading the entire group', () => {
  render(agenda());
  jest.mocked(withTiming).mockClear();
  fireEvent.press(screen.getByLabelText('未来 1'));
  expect(withTiming).not.toHaveBeenCalled();
  const row = screen.getByText('出差', allRows);
  let container = row.parent;
  while (container && StyleSheet.flatten(container.props.style)?.overflow !== 'hidden') container = container.parent;
  expect(container).not.toBeNull();
  expect(StyleSheet.flatten(container!.props.style).opacity).toBeUndefined();
  measure('出差', 0);
  expect(withTiming).not.toHaveBeenCalled();
  measure('出差');
  expect(withTiming).toHaveBeenCalled();
});

test('collapse hides content immediately and releases it only after the animation finishes', () => {
  render(agenda());
  measure('开会');
  jest.mocked(withTiming).mockClear();
  fireEvent.press(screen.getByLabelText('今天 1'));
  expect(screen.queryByText('开会')).toBeNull();
  expect(screen.getByText('开会', allRows)).toBeTruthy();
  completeCollapse();
  flushPending();
  expect(screen.queryByText('开会', allRows)).toBeNull();
  expect(screen.getByText('退书')).toBeTruthy();
});

test('reopening a section invalidates a collapse callback already queued on the UI thread', () => {
  render(agenda());
  measure('退书');
  jest.mocked(withTiming).mockClear();
  fireEvent.press(screen.getByLabelText('逾期 1'));
  completeCollapse();
  fireEvent.press(screen.getByLabelText('逾期 1'));
  flushPending();
  expect(screen.getByRole('button', { name: '逾期 1', expanded: true })).toBeTruthy();
  expect(screen.getByText('退书')).toBeTruthy();
  // The reopened list must retain its measurement for the next collapse.
  jest.mocked(withTiming).mockClear();
  fireEvent.press(screen.getByLabelText('逾期 1'));
  expect(screen.getByText('退书', allRows)).toBeTruthy();
  completeCollapse();
  flushPending();
  expect(screen.queryByText('退书', allRows)).toBeNull();
});

test('reduced motion shows and releases rows without waiting for an animation', () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  render(agenda());
  fireEvent.press(screen.getByLabelText('未来 1'));
  expect(screen.getByText('出差')).toBeTruthy();
  measure('出差');
  fireEvent.press(screen.getByLabelText('未来 1'));
  expect(screen.queryByText('出差', allRows)).toBeNull();
  expect(withTiming).not.toHaveBeenCalled();
});

test.each([['search', true, undefined], ['reveal', false, 'c']] as const)(
  '%s opens the future group without waiting for manual expansion',
  (_, searching, revealId) => {
    const view = render(agenda());
    jest.mocked(withTiming).mockClear();
    view.rerender(agenda(searching, revealId));
    expect(withTiming).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '未来 1', expanded: true })).toBeTruthy();
    expect(screen.getByText('出差')).toBeTruthy();
  },
);
