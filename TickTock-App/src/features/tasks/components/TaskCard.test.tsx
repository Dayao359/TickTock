import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import TaskCard from './TaskCard';

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-screen-transitions', () => ({ createBoundaryComponent: (value: unknown) => value }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: jest.requireActual('react-native').View },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));

const day = '2026-12-27';
const task = normalizeTask({
  id: 'one', title: '交付样稿', date: day, priority: 'low',
  reminder: day + 'T03:30:00Z', scheduleZone: 'Asia/Shanghai',
});
const list = { id: 'work', label: '工作', color: '#3466AA' };

test('keeps the raised Today card geometry in lists and includes the source only across lists', () => {
  const props = { task, today: day, onPress: jest.fn(), onToggleComplete: jest.fn(), metadataRowHeight: 20 };
  const view = render(<TaskCard {...props} />);
  const surface = { borderRadius: 16, elevation: 2, shadowRadius: 4, shadowOpacity: 0.05, minHeight: 58 };
  expect(view.getByLabelText(task.title)).toHaveStyle(surface);
  expect(view.getByText('今天')).toBeTruthy();
  expect(view.queryByText(list.label)).toBeNull();
  view.rerender(<TaskCard {...props} list={list} />);
  expect(view.getByLabelText(task.title)).toHaveStyle(surface);
  expect(view.getByText(list.label)).toBeTruthy();
  expect(view.queryByText('今天')).toBeNull();
});

test('shows the source and reminder without a low priority label, and separates press and long press', () => {
  const onPress = jest.fn(), onLongPress = jest.fn(), onToggleComplete = jest.fn();
  const view = render(<TaskCard {...{ task, list, onPress, onLongPress, onToggleComplete }} today={day} />);
  expect(view.getByText('11:30')).toBeTruthy();
  expect(view.getByText('工作')).toBeTruthy();
  expect(view.queryByText('低')).toBeNull();
  fireEvent.press(view.getByText('交付样稿'));
  expect(onPress.mock.calls[0][0]).toBe('one');
  fireEvent(view.getByText('交付样稿'), 'longPress');
  expect(onLongPress).toHaveBeenCalledWith(task);
  expect(onToggleComplete).not.toHaveBeenCalled();
});

test('completed and trashed tasks have the correct secondary actions', () => {
  const props = { today: day, onPress: jest.fn(), onToggleComplete: jest.fn() };
  const done = { ...task, completed: true, completedAt: new Date(2026, 11, 27, 13, 30).toISOString() };
  const view = render(<TaskCard {...props} task={done} />);
  expect(view.queryByText('11:30')).toBeNull();
  expect(view.getByText('13:30 完成')).toBeTruthy();
  expect(view.getByLabelText('取消完成 交付样稿')).toBeTruthy();
  view.rerender(<TaskCard {...props} task={{ ...done, deleted: true }} />);
  fireEvent.press(view.getByLabelText('恢复 交付样稿'), { stopPropagation: jest.fn() });
  expect(props.onToggleComplete).toHaveBeenCalledWith('one');
});
