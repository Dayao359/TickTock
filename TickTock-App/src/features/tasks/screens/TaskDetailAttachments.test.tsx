import React from 'react';
import { View } from 'react-native';
import { act, fireEventAsync, render, waitFor } from '@testing-library/react-native';
import { TaskEditor, type TaskCreationInput } from './TaskDetailScreen';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { tasksApi } from '@/features/tasks/api/tasksApi';
import { pickImage, uploadImage } from '@/shared/lib/imagePicker';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { showToast } from '@/shared/components/ui/Toast';
import { AppDialog } from '@/shared/components/ui/AppDialog';
import FilterTaskRoute from '../../../../app/(workspace)/filter/[filter]/[taskId]';
import CollectionTaskRoute from '../../../../app/(workspace)/list/[listId]/task/[taskId]';
import DirectTaskRoute from '../../../../app/task/[id]';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@/shared/components/ui/CalendarPicker', () => () => null);
// The test renderer has no native menu window or measured coordinates.
jest.mock('@/shared/components/ui/AnchoredMenu', () => ({
  MenuHost: ({ children }: { children: React.ReactNode }) => children,
  AnchoredMenu: ({ children }: { children: (height: number) => React.ReactNode }) => children(48),
}));
beforeAll(() => {
  jest.spyOn(View.prototype, 'measure').mockImplementation(callback => callback(0, 0, 200, 48, 20, 100));
});
afterAll(() => { jest.restoreAllMocks(); });
const mockBack = jest.fn();
let mockRouteParams: Record<string, string | undefined>;
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockRouteParams,
  useRouter: () => ({ back: mockBack }),
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock(
  '@/shared/components/ui/KeyboardSafeScrollView',
  () => require('react-native').ScrollView,
);
jest.mock('@/features/local/WorkspaceImage', () => () => null);
jest.mock('@/shared/lib/imagePicker', () => ({ pickImage: jest.fn(), uploadImage: jest.fn() }));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/features/local/reminders', () => ({ allowReminders: jest.fn().mockResolvedValue(true) }));
jest.mock('@/features/tasks/api/tasksApi', () => ({ tasksApi: { update: jest.fn() } }));
jest.mock('@/features/focus/api/focusApi', () => ({
  focusApi: { taskSummary: async () => ({ data: { seconds: 2700, sessions: 2 } }) },
}));

test('remote task refresh preserves an active draft and autosaves only locally changed fields', async () => {
  const task = normalizeTask({ id: 'edit', title: '原始标题', content: '描述' });
  useWorkspaceStore.setState({ tasks: [task] });
  const update = jest.mocked(tasksApi.update);
  update.mockResolvedValueOnce({ success: true, data: task });
  const screen = render(<TaskEditor id={task.id} onBack={jest.fn()} />);
  await fireEventAsync.changeText(screen.getByPlaceholderText('添加描述...'), '正在编辑');
  act(() => useWorkspaceStore.setState({ tasks: [{ ...task, title: '远程修改' }] }));
  expect(screen.getByDisplayValue('正在编辑')).toBeTruthy();
  await waitFor(() => expect(update).toHaveBeenCalledWith(task.id, { content: '正在编辑' }));
  await waitFor(() => expect(screen.getByLabelText('任务名称')).toHaveDisplayValue('远程修改'));
  expect(update).toHaveBeenCalledTimes(1);
  update.mockClear();
});

test('the grouped editor exposes its detailed draft for creation from the quick form', async () => {
  const creationInput = React.createRef<TaskCreationInput>();
  const screen = render(<TaskEditor id="new" onBack={jest.fn()}
    initialTitle="会议纪要" initialDate="2026-12-11" creationInput={creationInput} />);
  await fireEventAsync.press(screen.getByLabelText('优先级'));
  await fireEventAsync.press(screen.getByRole('radio', { name: '高' }));
  await fireEventAsync.changeText(screen.getByPlaceholderText('添加描述...'), '记录后续安排');
  await fireEventAsync.press(screen.getByText('标签'));
  const tag = screen.getByPlaceholderText('添加标签...');
  await fireEventAsync.changeText(tag, '工作');
  await fireEventAsync(tag, 'submitEditing');
  expect(creationInput.current?.()).toMatchObject({
    groupId: null,
    details: { content: '记录后续安排', date: '2026-12-11', priority: 'high', tags: expect.arrayContaining(['工作']) },
  });
});

test('the new-task draft retains selected weekdays and reminder when returning from the schedule dialog', async () => {
  const creationInput = React.createRef<TaskCreationInput>();
  const screen = render(<TaskEditor id="new" onBack={jest.fn()} initialDate="2099-01-05" creationInput={creationInput} />);
  await fireEventAsync.press(screen.getByText('重复与提醒'));
  await fireEventAsync.press(screen.getByLabelText('重复频率'));
  await fireEventAsync.press(screen.getByText('每周'));
  await fireEventAsync.press(screen.getByLabelText('周三'));
  await fireEventAsync(screen.getByLabelText('到点提醒'), 'valueChange', true);
  await fireEventAsync.press(screen.getByLabelText('快捷提醒'));
  await fireEventAsync.press(screen.getByRole('radio', { name: '明天 9 点' }));
  expect(screen.getByLabelText('快捷提醒')).toHaveAccessibilityValue({ text: '明天 9 点' });
  await fireEventAsync.press(screen.getByLabelText('提醒时间'));
  await fireEventAsync.press(screen.getByLabelText('小时 17'));
  await fireEventAsync.press(screen.getByLabelText('分钟 30'));
  await fireEventAsync.press(screen.getByText('确定'));
  expect(screen.getByLabelText('提醒时间')).toHaveAccessibilityValue({ text: '17:30' });
  expect(screen.getByLabelText('快捷提醒')).toHaveAccessibilityValue({ text: '选择预设' });
  await fireEventAsync.press(screen.getByText('保存时间安排'));
  await waitFor(() => expect(creationInput.current?.()?.details.repeat).toBe('weekly'));
  const fields = creationInput.current?.()?.details;
  expect(fields?.repeat).toBe('weekly');
  expect((fields?.repeatDays ?? 0) & 8).toBe(8);
  const reminder = new Date(fields!.reminder!);
  expect([reminder.getHours(),reminder.getMinutes()]).toEqual([17,30]);
});

test('an unlinked picture can be retried without picking again; failed removal keeps the attachment', async () => {
  const task = normalizeTask({ id: 'local-task', title: '读书' });
  useWorkspaceStore.setState({ tasks: [task] });
  jest.mocked(pickImage).mockResolvedValue({ uri: 'file:///photo', width: 1, height: 1 });
  jest.mocked(uploadImage).mockResolvedValue({ success: true, url: 'photo' });
  const update = jest.mocked(tasksApi.update);
  let rejectLink!: (e: Error) => void;
  update.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectLink = reject;
      }),
  );
  const screen = render(<><TaskEditor id={task.id} onBack={jest.fn()} /><AppDialog /></>);
  expect(await screen.findByText('累计专注 45 分钟 · 2 次')).toBeTruthy();
  await fireEventAsync.press(screen.getByText('附件'));
  await fireEventAsync.press(screen.getByText('选择图片'));
  await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
  expect(showToast).not.toHaveBeenCalledWith(expect.anything(), 'success');
  expect(screen.queryByLabelText('移除附件')).toBeNull();
  await act(async () => rejectLink(Error('offline')));
  const retry = await screen.findByText('重试保存附件');
  update.mockResolvedValueOnce({ success: true, data: task });
  await fireEventAsync.press(retry);
  const remove = await screen.findByLabelText('移除附件');
  expect(screen.queryByText('重试保存附件')).toBeNull();
  expect(showToast).toHaveBeenCalledWith('图片已保存到任务', 'success');
  expect(uploadImage).toHaveBeenCalledTimes(1);
  expect(pickImage).toHaveBeenCalledTimes(1);
  update.mockRejectedValueOnce(Error('offline'));
  await fireEventAsync.press(remove);
  expect(update).toHaveBeenNthCalledWith(3, task.id, { attachments: [] });
  await screen.findByText('重试保存附件');
  expect(screen.getByLabelText('移除附件')).toBeTruthy();
  update.mockResolvedValueOnce({ success: true, data: task });
  await fireEventAsync.press(screen.getByText('重试保存附件'));
  expect(update).toHaveBeenNthCalledWith(4, task.id, { attachments: [] });
  await waitFor(() => expect(screen.queryByLabelText('移除附件')).toBeNull());
});

test.each([
  { entry: 'today', Route: FilterTaskRoute, params: { filter: 'today', taskId: 'one' } },
  { entry: 'matrix', Route: FilterTaskRoute, params: { filter: 'matrix', taskId: 'one' } },
  { entry: 'list', Route: CollectionTaskRoute, params: { listId: 'work', taskId: 'one' } },
  { entry: 'widget all tasks', Route: DirectTaskRoute, params: { id: 'one' } },
])('$entry opens the grouped editor and saves only the edited field on the same task', async ({ Route, params }) => {
  mockRouteParams = params;
  mockBack.mockClear();
  const task = normalizeTask({
    id: 'one', title: '周报', content: '旧说明', date: '', groupId: 'work',
    tags: ['工作'], attachments: ['photo'], subtasks: [{ id: 'child', title: '核对数字', completed: false }],
  });
  useWorkspaceStore.setState({ tasks: [task], groups: [{ id: 'work', label: '项目', color: '#2563EB' }] });
  const update = jest.mocked(tasksApi.update).mockClear().mockResolvedValue({ success: true, data: task });
  const screen = render(<SafeAreaProvider initialMetrics={{
    frame: { x: 0, y: 0, width: 320, height: 640 }, insets: { top: 20, left: 0, bottom: 10, right: 0 },
  }}><Route /></SafeAreaProvider>);
  expect(screen.getByRole('header', { name: '任务详情' })).toBeTruthy();
  expect(screen.getByLabelText('任务名称')).toHaveDisplayValue('周报');
  expect(screen.getByText('任务描述')).toBeTruthy();
  expect(screen.getByLabelText('分组')).toHaveAccessibilityValue({ text: '项目' });
  expect(screen.getByText('核对数字')).toBeTruthy();
  expect(screen.queryByLabelText('创建任务')).toBeNull();
  await fireEventAsync.changeText(screen.getByPlaceholderText('添加描述...'), '新说明');
  await fireEventAsync.press(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
  expect(update.mock.calls).toEqual([['one', { content: '新说明' }]]);
  expect(useWorkspaceStore.getState().tasks).toEqual([{ ...task, content: '新说明' }]);
});

test('a failed save can be retried on the same task before leaving the editor', async () => {
  const task = normalizeTask({ id: 'retry', title: '复查' });
  useWorkspaceStore.setState({ tasks: [task] });
  const update = jest.mocked(tasksApi.update).mockClear()
    .mockRejectedValueOnce(Error('offline')).mockResolvedValue({ success: true, data: task });
  const back = jest.fn();
  const screen = render(<TaskEditor id={task.id} onBack={back} />);
  await fireEventAsync.changeText(screen.getByLabelText('任务名称'), '复查附件');
  await fireEventAsync.press(screen.getByRole('button', { name: '保存' }));
  expect(back).not.toHaveBeenCalled();
  await fireEventAsync.press(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
  expect(update.mock.calls).toEqual([
    ['retry', { title: '复查附件' }],
    ['retry', { title: '复查附件' }],
  ]);
});

test('leaving before debounce writes the last valid edit', async () => {
  const task = normalizeTask({ id: 'back', title: '待整理' });
  useWorkspaceStore.setState({ tasks: [task] });
  const update = jest.mocked(tasksApi.update).mockClear().mockResolvedValue({ success: true, data: task });
  const screen = render(<TaskEditor id={task.id} onBack={jest.fn()} />);
  await fireEventAsync.changeText(screen.getByLabelText('任务名称'), '整理资料');
  screen.unmount();
  await waitFor(() => expect(update.mock.calls).toEqual([['back', { title: '整理资料' }]]));
});
