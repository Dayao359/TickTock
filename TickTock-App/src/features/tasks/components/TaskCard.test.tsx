import React from 'react';
import { Keyboard } from 'react-native';
import { fireEvent, fireEventAsync, render } from '@testing-library/react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import TaskCard from './TaskCard';

const mockOpen = jest.fn();
jest.mock('@/shared/components/ui/GlassActions', () => ({
  GlassActions: ({ ref }: { ref: React.Ref<unknown> }) => {
    jest.requireActual('react').useImperativeHandle(ref, () => ({ open: mockOpen }));
    return null;
  },
}));
const menu = { items: [{ id: 'batch', title: '多选' }], onAction: jest.fn() };
const point = { nativeEvent: { pageX: 87, pageY: 265 } };
const mockWiggle = jest.fn();
jest.mock('@/shared/components/ui/useCardWiggle', () => ({ useCardWiggle: () => ({ feedback: {}, wiggle: mockWiggle }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'inserted' }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-screen-transitions', () => ({ createBoundaryComponent: (value: unknown) => value }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, FadeIn: { duration: jest.fn() }, FadeOut: { duration: jest.fn() }, default: { View: jest.requireActual('react-native').View },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));

const day = '2026-12-27';
test('step progress expands in place and long press opens a menu without changing selection', () => {
  const item = normalizeTask({ id: 'first', title: '例程', subtasks: [
    { id: 'water', title: '喝水', completed: true }, { id: 'run', title: '跑步', completed: false },
  ] });
  const props = { task: item, onPress: jest.fn(), onSteps: jest.fn(), onToggleComplete: jest.fn(), menu };
  const view = render(<TaskCard {...props} />);
  expect(view.getByText('1/2')).toBeTruthy();
  fireEvent.press(view.getByLabelText('例程'));
  fireEvent.press(view.getByLabelText('跑步'));
  expect(props.onSteps).toHaveBeenCalledWith([item.subtasks[0], { ...item.subtasks[1], completed: true }]);
  fireEvent.press(view.getByLabelText('例程'));
  expect(view.queryByText('跑步')).toBeNull();
  fireEvent(view.getByLabelText('例程'), 'longPress', point);
  expect(mockOpen).toHaveBeenCalledWith(87, 265);
  expect(menu.onAction).not.toHaveBeenCalled();
  expect(mockWiggle).toHaveBeenCalled();
  view.rerender(<TaskCard {...props} selected />);
  fireEvent.press(view.getByLabelText('例程'));
  expect(props.onPress).toHaveBeenCalled();
  expect(view.queryByText('跑步')).toBeNull();
});
test('the undated task picker opens task actions instead of completing the task', () => {
  const onPress = jest.fn(), onToggleComplete = jest.fn();
  const item = normalizeTask({ id: 'undated', title: '整理笔记' });
  const view = render(<TaskCard planView="pick" task={item} today={day} {...{ onPress, onToggleComplete }} />);
  expect(view.getByText('无截止日期')).toBeTruthy();
  fireEvent.press(view.getByLabelText('加入今日计划 整理笔记'), { stopPropagation: jest.fn() });
  expect(onPress.mock.calls[0][0]).toBe(item.id);
  expect(onToggleComplete).not.toHaveBeenCalled();
});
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
  const onPress = jest.fn(), onToggleComplete = jest.fn();
  const view = render(<TaskCard {...{ task, list, onPress, menu, onToggleComplete }} today={day} />);
  expect(view.getByText('11:30')).toBeTruthy();
  expect(view.getByText('工作')).toBeTruthy();
  expect(view.queryByText('低')).toBeNull();
  fireEvent.press(view.getByText('交付样稿'));
  expect(onPress.mock.calls[0][0]).toBe('one');
  fireEvent(view.getByText('交付样稿'), 'longPress', point);
  expect(mockOpen).toHaveBeenCalledWith(87, 265);
  expect(menu.onAction).not.toHaveBeenCalled();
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

test('progress opens a row editor that inserts after the tapped step and keeps a blank last row', async () => {
  const task = normalizeTask({ id: 'a', title: '打包', subtasks: [
    { id: 'one', title: '衣服', completed: true }, { id: 'two', title: '鞋子', completed: false },
  ] });
  const props = { task, onPress: jest.fn(), onSteps: jest.fn(), onToggleComplete: jest.fn() };
  const view = render(<TaskCard {...props} />);
  fireEvent.press(view.getByText('1/2'));
  expect(view.queryByText('添加步骤')).toBeNull();
  fireEvent.press(view.getByLabelText('添加步骤 衣服'));
  fireEvent.changeText(view.getByLabelText('步骤名称'), '袜子');
  await fireEventAsync.press(view.getByLabelText('添加'));
  expect(props.onSteps).toHaveBeenCalledWith([
    task.subtasks[0], { title: '袜子', completed: false, id: 'inserted' }, task.subtasks[1],
  ]);
  view.rerender(<TaskCard {...props} task={{ ...task, subtasks: props.onSteps.mock.calls[0][0] }} />);
  expect(view.queryByLabelText('步骤名称')).toBeNull();
  view.rerender(<TaskCard {...props} task={{ ...task, subtasks: [] }} />);
  expect(view.getByLabelText('步骤名称')).toBeTruthy();
});

test('cancelling the inline editor dismisses the keyboard without saving', () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss');
  const task = normalizeTask({ id: 'id', title: '出门', subtasks: [{ id: 'a', title: '钥匙', completed: false }] });
  const onSteps = jest.fn();
  const view = render(<TaskCard task={task} onSteps={onSteps} onPress={jest.fn()} onToggleComplete={jest.fn()} />);
  fireEvent.press(view.getByText('0/1'));
  fireEvent.press(view.getByLabelText('添加步骤 钥匙'));
  fireEvent.changeText(view.getByLabelText('步骤名称'), '手机');
  fireEvent.press(view.getByLabelText('取消'));
  expect(dismiss).toHaveBeenCalled();
  expect(view.queryByLabelText('步骤名称')).toBeNull();
  expect(onSteps).not.toHaveBeenCalled();
  dismiss.mockRestore();
});
