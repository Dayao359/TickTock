import React from 'react';
import { act, fireEvent, fireEventAsync, render } from '@testing-library/react-native';
import EditorExpansion from '@/shared/components/ui/EditorExpansion';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import TaskActionDialog, { type TaskActionRequest } from './TaskActionDialog';
import { PlanContext } from '../useDailyPlan';

jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('../screens/TaskDetailScreen', () => ({
  TaskEditor: ({ id, onBack }: { id: string; onBack: () => void }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text onPress={onBack}>{'编辑 ' + id}</Text>;
  },
}));
jest.mock('@/shared/components/ui/EditorExpansion', () => function MockExpansion({ children }: { children: React.ReactNode }) {
  return children;
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 32, bottom: 20, left: 0, right: 0 }),
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: jest.requireActual('react-native').View },
  useSharedValue: (value: number) => ({ value }), useAnimatedStyle: () => ({}),
  FadeIn: { duration: jest.fn() },
  FadeInLeft: { duration: () => ({ easing: () => ({}) }) },
  FadeInRight: { duration: () => ({ easing: () => ({}) }) },
  useReducedMotion: () => false, cancelAnimation: jest.fn(), Easing: { in: jest.fn(), bezier: jest.fn() },
  withTiming: (value: number, _: unknown, done?: (finished: boolean) => void) => { done?.(true); return value; },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: () => void) => fn() }));
jest.mock('@/shared/components/ui/MotionWindow', () => ({
  MotionModal: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/shared/lib/taskUtils', () => ({
  ...jest.requireActual('@/shared/lib/taskUtils'), getTodayStr: () => '2026-12-31',
}));

const task = normalizeTask({ id: 'a', title: '整理资料', date: '2026-12-29' });
const other = normalizeTask({ id: 'b', title: '确认排期', date: '2027-01-01' });

test.each([true, false])('plan membership %s changes separately from rescheduling', async included => {
  const onAction = jest.fn();
  const view = render(<PlanContext.Provider value={{ ids: included ? [other.id] : [], save: jest.fn() }}>
    <TaskActionDialog request={{ kind: 'detail', task: other, inPlanner: true }} onAction={onAction} onClose={jest.fn()} />
  </PlanContext.Provider>);
  expect(view.getByText('改期')).toBeTruthy();
  await fireEventAsync.press(view.getByText(included ? '移出今日计划' : '加入今日计划'));
  expect(onAction).toHaveBeenCalledWith({ kind: 'dailyPlan', task: other, add: !included });
});
const open = (request: TaskActionRequest) => {
  const onAction = jest.fn();
  const onClose = jest.fn();
  const view = render(<TaskActionDialog request={request} onAction={onAction} onClose={onClose} />);
  const tap = (text: string) => fireEventAsync.press(view.getByText(text));
  return { onAction, onClose, view, tap };
};

test('batch starts from the tapped task after the centered dialog closes', async () => {
  const { tap, onAction, onClose } = open({ kind: 'detail', task, origin: { x: 80, y: 130 } });
  await tap('批量操作');
  expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onAction.mock.invocationCallOrder[0]);
  expect(onAction.mock.calls[0][0].kind).toBe('batch');
  expect(onAction.mock.calls[0][0].task).toBe(task);
});

test('date selection stays in the same dialog and requires confirmation', async () => {
  const { tap, onAction } = open({ kind: 'detail', task });
  await tap('改期');
  await tap('明天');
  expect(onAction).not.toHaveBeenCalled();
  await tap('确定改期');
  expect(onAction).toHaveBeenCalledWith({ kind: 'plan', date: '2027-01-01', tasks: [task] });
  expect(onAction.mock.calls[0][0].tasks[0]).toBe(task);
});

test.each(['返回', '取消', '系统返回'])('%s goes from rescheduling to the original card and drops the draft', async method => {
  const { view, tap, onAction, onClose } = open({ kind: 'detail', task });
  expect(view.queryByLabelText('返回')).toBeNull();
  await tap('改期');
  expect(view.getByLabelText('返回')).toBeTruthy();
  await tap('明天');
  if (method === '系统返回') act(() => view.UNSAFE_getByType(MotionModal).props.onRequestClose());
  else if (method === '返回') await fireEventAsync.press(view.getByLabelText('返回'));
  else await tap('取消');
  expect(view.getByText('批量操作')).toBeTruthy();
  expect(view.getByText(task.title)).toBeTruthy();
  expect(view.queryByText('修改截止日期')).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  expect(onAction).not.toHaveBeenCalled();
  await tap('改期');
  expect(view.getByText('确定改期')).toBeDisabled();
  await fireEventAsync.press(view.getByLabelText('关闭'));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onAction).not.toHaveBeenCalled();
});

test('single delete from the card drops the measured action panel and keeps confirmation outside the task scroller', async () => {
  const { tap, view, onAction } = open({ kind: 'detail', task });
  const actions = view.getByTestId('task-action-panel');
  await tap('移至回收站');
  expect(view.getByTestId('task-action-panel')).not.toBe(actions);
  expect(view.getByText('共 1 项')).toBeTruthy();
  await tap('取消');
  expect(onAction).not.toHaveBeenCalled();
});

test('direct rescheduling returns to selection without an extra card when canceled', async () => {
  const { view, tap, onAction, onClose } = open({ kind: 'plan', tasks: [task, other] });
  expect(view.queryByLabelText('返回')).toBeNull();
  await tap('取消');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onAction).not.toHaveBeenCalled();
});

test('batch date changes include every task when all deadlines change', async () => {
  const { tap, onAction } = open({ kind: 'plan', tasks: [task, other] });
  await tap('后天');
  await tap('确定改期');
  expect(onAction).toHaveBeenCalledWith({ kind: 'plan', date: '2027-01-02', tasks: [task, other] });
});

test('batch rescheduling previews and submits only the tasks with a different deadline', async () => {
  const { tap, view, onAction } = open({ kind: 'plan', tasks: [task, other] });
  expect(view.getByText('共 2 项')).toBeTruthy();
  await tap('明天');
  expect(view.getByText('共 1 项')).toBeTruthy();
  await tap('后天');
  expect(view.getByText('共 2 项')).toBeTruthy();
  await tap('明天');
  await tap('确定改期');
  expect(onAction).toHaveBeenCalledWith({ kind: 'plan', date: other.date, tasks: [task] });
});

test('a shared existing deadline cannot be submitted through a shortcut or the calendar', async () => {
  const { tap, view, onAction } = open({ kind: 'plan', tasks: [{ ...task, date: other.date }, other] });
  expect(view.queryByText('明天')).toBeNull();
  await tap('自定义日期');
  await fireEventAsync.press(view.getByLabelText(/^2027-01-01/));
  expect(view.getByRole('button', { name: '确定改期' })).toBeDisabled();
  expect(onAction).not.toHaveBeenCalled();
});

test('the shared calendar validates past dates before accepting a custom deadline', async () => {
  const { tap, view, onAction } = open({ kind: 'plan', tasks: [task] });
  await tap('自定义日期');
  await fireEventAsync.press(view.getByLabelText(/^2026-12-30/));
  expect(view.getByText('请选择今天或未来的其他日期')).toBeTruthy();
  expect(view.getByRole('button', { name: '确定改期' })).toBeDisabled();
  await tap('自定义日期');
  await fireEventAsync.press(view.getByLabelText(/^2027-01-04/));
  await tap('确定改期');
  expect(onAction).toHaveBeenCalledWith({ kind: 'plan', date: '2027-01-04', tasks: [task] });
});

test.each(['返回', '系统返回'])('task details expand from the modal and %s collapses to the same actions', async method => {
  const { tap, view, onClose, onAction } = open({ kind: 'detail', task });
  const origin = { x: 24, y: 108, width: 312, height: 384 };
  fireEvent(view.getByTestId('task-action-panel'), 'layout', { nativeEvent: { layout: origin } });
  await tap('任务详情');
  const expansion = () => view.UNSAFE_getByType(EditorExpansion).props;
  expect(expansion().origin).toEqual(origin);
  expect(expansion().active).toBe(true);
  expect(view.getByText('编辑 a')).toBeTruthy();
  if (method === '系统返回') act(() => view.UNSAFE_getByType(MotionModal).props.onRequestClose());
  else await tap('编辑 a');
  expect(expansion().active).toBe(false);
  act(() => expansion().onCollapsed?.());
  expect(view.getByText('批量操作')).toBeTruthy();
  expect(view.queryByText('编辑 a')).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  expect(onAction).not.toHaveBeenCalled();
});

test.each([['进入专注', 'focus'], ['标记完成', 'toggle']])(
  'task actions keep %s accessible', async (label, kind) => {
    const { tap, onAction } = open({ kind: 'detail', task });
    await tap(label);
    expect(onAction).toHaveBeenCalledWith({ kind, task });
  },
);

test('canceling batch removal never dispatches a mutation', async () => {
  const { tap, view, onClose, onAction } = open({ kind: 'remove', tasks: [task, other] });
  expect(view.getByText(task.title)).toBeTruthy();
  expect(view.getByText(other.title)).toBeTruthy();
  await tap('取消');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onAction).not.toHaveBeenCalled();
});

test('completed tasks can be moved to trash but cannot be rescheduled', async () => {
  const done = { ...task, completed: true };
  const { tap, view, onAction } = open({ kind: 'detail', task: done });
  expect(view.queryByText('改期')).toBeNull();
  await tap('移至回收站');
  expect(onAction).not.toHaveBeenCalled();
  await tap('移至回收站');
  expect(onAction).toHaveBeenCalledWith({ kind: 'remove', tasks: [done] });
});

describe('trash selection', () => {
  const selected = [task, other].map(row => ({ ...row, deleted: true }));
  const unselected = { ...selected[0], id: 'c', title: '另外一条' };
  beforeEach(() => useWorkspaceStore.setState({ tasks: [...selected, unselected] }));
  afterEach(() => act(() => useWorkspaceStore.setState({ tasks: [] })));

  test('deleted tasks have no card action dialog', () => {
    const { view } = open({ kind: 'detail', task: selected[0] });
    expect(view.toJSON()).toBeNull();
  });

  test('purge previews the exact list and only dispatches after confirmation', async () => {
    const rows = selected.slice();
    const { tap, view, onAction } = open({ kind: 'purge', tasks: rows });
    rows.push(unselected);
    expect(view.getByText('共 2 项')).toBeTruthy();
    expect(view.getByText(task.title)).toBeTruthy();
    expect(view.getByText(other.title)).toBeTruthy();
    expect(view.queryByText(unselected.title)).toBeNull();
    expect(view.getByText('此操作不可撤销，确认删除？')).toBeTruthy();
    expect(onAction).not.toHaveBeenCalled();
    await tap('永久删除');
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledWith({ kind: 'purge', tasks: selected });
    expect(onAction.mock.calls[0][0].tasks[0]).toBe(selected[0]);
  });

  test('stale rows disable confirmation without silently changing the selection', async () => {
    const { tap, view, onAction, onClose } = open({ kind: 'purge', tasks: selected });
    act(() => useWorkspaceStore.setState({ tasks: [{ ...selected[0], deleted: false }, selected[1]] }));
    expect(view.getByText('选中的任务已变更，请重新选择。')).toBeTruthy();
    expect(view.getByRole('button', { name: '永久删除' })).toBeDisabled();
    await tap('取消');
    expect(onAction).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

test('progress details show early completions separately', async () => {
  const { view, tap, onClose, onAction } = open({ kind: 'progress', done: 2, total: 5, late: 1, remaining: 2, early: 1 });
  expect(view.getByText('2 / 5')).toBeTruthy();
  expect(view.getByText('提前完成')).toBeTruthy();
  await tap('知道了');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onAction).not.toHaveBeenCalled();
});
