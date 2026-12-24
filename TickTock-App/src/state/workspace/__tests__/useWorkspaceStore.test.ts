import { groupsApi } from '@/features/tasks/api/groupsApi';
import { tasksApi } from '@/features/tasks/api/tasksApi';
import { fetchPagedData } from '@/shared/api/pagination';
import type { Task } from '@/shared/types';
import { getTodayStr } from '@/shared/lib/taskUtils';
import { showToast } from '@/shared/components/ui/Toast';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { defaultListId } from '@/features/tasks/taskViews';
import { preferences, savePreference } from '@/features/local/database';
import * as SecureStore from 'expo-secure-store';

jest.mock('@/features/local/database', () => ({ preferences: jest.fn(), savePreference: jest.fn() }));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));

jest.mock('@/features/tasks/api/tasksApi', () => ({
  tasksApi: {
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('@/features/tasks/api/groupsApi', () => ({
  groupsApi: {
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('@/shared/api/pagination', () => ({
  fetchPagedData: jest.fn(),
}));

jest.mock('@/shared/api/client', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedTasksApi = jest.mocked(tasksApi);
const mockedGroupsApi = jest.mocked(groupsApi);
const mockedFetchPagedData = jest.mocked(fetchPagedData);

const TASK: Task = {
  id: 'task-1',
  title: '测试任务',
  content: '',
  date: '2026-07-19',
  priority: 'none',
  group: '工作',
  groupId: 'group-1',
  completed: false,
  deleted: false,
  pinned: false,
  subtasks: [],
  tags: [],
  reminder: '',
  reminderFired: false,
  repeat: 'none',
  createdAt: '2026-07-19T00:00:00.000Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  useWorkspaceStore.getState().clearAll();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('useWorkspaceStore', () => {
  it('本地默认清单只保存名称，不创建分组或移动未分类任务', async () => {
    jest.mocked(preferences).mockResolvedValueOnce({ defaultListName: '收件箱' });
    const item = { ...TASK, group: '', groupId: null };
    useWorkspaceStore.setState({ tasks: [item] });
    const store = useWorkspaceStore.getState();
    await store.loadDefaultListName({ localId: 'first' });
    expect(useWorkspaceStore.getState().defaultListName).toBe('收件箱');
    await store.renameGroup(defaultListId, '  随手记  ');
    expect(savePreference).toHaveBeenCalledWith('first', 'defaultListName', '随手记');
    await store.deleteGroup(defaultListId);
    expect(useWorkspaceStore.getState()).toMatchObject({ defaultListName: '随手记', groups: [], tasks: [item] });
    expect(mockedGroupsApi.update).not.toHaveBeenCalled();
    expect(mockedGroupsApi.create).not.toHaveBeenCalled();
    expect(mockedGroupsApi.delete).not.toHaveBeenCalled();
    expect(mockedTasksApi.update).not.toHaveBeenCalled();
  });

  it('在线账号在本机各自保存默认清单名称，切换账号时不沿用上一个名称', async () => {
    const store = useWorkspaceStore.getState();
    await store.loadDefaultListName({ accountId: 'a@example.test' });
    await store.renameGroup(defaultListId, '备忘');
    const key = jest.mocked(SecureStore.setItemAsync).mock.calls[0][0];
    expect(key).toMatch(/^[a-zA-Z0-9_.-]+$/);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(key, '备忘');
    await store.loadDefaultListName({ accountId: 'b@example.test' });
    expect(SecureStore.getItemAsync).not.toHaveBeenLastCalledWith(key);
    expect(useWorkspaceStore.getState().defaultListName).toBeNull();
    jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce('备忘');
    await store.loadDefaultListName({ accountId: 'a@example.test' });
    expect(SecureStore.getItemAsync).toHaveBeenLastCalledWith(key);
    expect(useWorkspaceStore.getState().defaultListName).toBe('备忘');
  });

  it('旧的读取结果和保存失败都不会覆盖已保存的默认清单名称', async () => {
    const store = useWorkspaceStore.getState();
    let resolve!: (value: string) => void;
    jest.mocked(SecureStore.getItemAsync).mockReturnValueOnce(new Promise<string>(done => { resolve = done; }));
    const pending = store.loadDefaultListName({ accountId: 'account-a' });
    await store.renameGroup(defaultListId, '备忘');
    resolve('旧名称');
    await pending;
    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('write failed'));
    await expect(store.renameGroup(defaultListId, '新名称')).rejects.toThrow('write failed');
    await expect(store.renameGroup(defaultListId, '  ')).rejects.toThrow();
    expect(useWorkspaceStore.getState().defaultListName).toBe('备忘');
  });

  it('从今日创建时一次提交编辑内容，刷新后仍能按日期找到', async () => {
    const details = { content: '详情', priority: 'high' as const, tags: ['工作'], date: getTodayStr() };
    const saved = { ...TASK, ...details, groupId: null };
    mockedTasksApi.create.mockResolvedValueOnce({ success: true, data: saved });
    const store = useWorkspaceStore.getState();
    await store.addTask(saved.title, null, details);
    expect(mockedTasksApi.create).toHaveBeenCalledWith({ title: saved.title, groupId: null, ...details, priority: 'HIGH' });
    expect(mockedTasksApi.update).not.toHaveBeenCalled();
    expect(store.getTasksByFilter('today')).toHaveLength(1);
    mockedFetchPagedData.mockImplementation(async (path) => path.startsWith('/tasks') ? [saved] as never[] : []);
    mockedGroupsApi.list.mockResolvedValueOnce({ success: true, data: [] });
    await store.reloadData();
    expect(store.getTasksByFilter('today')[0]).toMatchObject(details);
  });
  it('任务更新失败时应回滚乐观更新', async () => {
    useWorkspaceStore.setState({ tasks: [TASK] });
    mockedTasksApi.update.mockRejectedValueOnce(new Error('network'));

    await useWorkspaceStore.getState().updateTask(TASK.id, { title: '已修改' });

    expect(useWorkspaceStore.getState().tasks[0].title).toBe('测试任务');
  });

  it('普通逾期任务仍只提交完成状态，不生成重复项，也不拦截再次取消勾选', async () => {
    const reloadData = jest.fn();
    useWorkspaceStore.setState({ tasks: [{ ...TASK, date: '2020-01-01' }], reloadData });
    mockedTasksApi.update.mockResolvedValueOnce({ success: true, data: { ...TASK, completed: true } })
      .mockResolvedValueOnce({ success: true, data: TASK });
    const toggle = useWorkspaceStore.getState().toggleComplete;
    await toggle(TASK.id);
    expect(useWorkspaceStore.getState().tasks[0].completed).toBe(true);
    await toggle(TASK.id);
    expect(useWorkspaceStore.getState().tasks[0]).toMatchObject({ completed: false, completedAt: null });
    expect(mockedTasksApi.update.mock.calls).toEqual([
      [TASK.id, { completed: true }], [TASK.id, { completed: false }],
    ]);
    expect(reloadData).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it('完成后重复支持连点去重，失败时同时恢复原勾选状态与完成时间', async () => {
    const task: Task = { ...TASK, repeat: 'completion', repeatInterval: 3, repeatUnit: 'week', completedAt: null };
    const reloadData = jest.fn();
    useWorkspaceStore.setState({ tasks: [task], reloadData });
    const toggle = useWorkspaceStore.getState().toggleComplete;
    mockedTasksApi.update.mockRejectedValueOnce(Error('offline'));
    const first = toggle(task.id);
    const instant = useWorkspaceStore.getState().tasks[0].completedAt;
    expect(instant).toBeTruthy();
    expect(mockedTasksApi.update).toHaveBeenCalledWith(task.id, { completed: true, completedAt: instant });
    await Promise.all([first, toggle(task.id)]);
    expect(mockedTasksApi.update).toHaveBeenCalledTimes(1);
    expect(useWorkspaceStore.getState().tasks[0]).toEqual(task);
    const completed = { ...task, completed: true, completedAt: '2026-02-13T16:05:00.000Z' };
    useWorkspaceStore.setState({ tasks: [completed] });
    mockedTasksApi.update.mockResolvedValueOnce({ success: false, data: completed });
    await toggle(task.id);
    expect(mockedTasksApi.update).toHaveBeenLastCalledWith(task.id, { completed: false, completedAt: null });
    expect(useWorkspaceStore.getState().tasks[0]).toEqual(completed);
    expect(reloadData).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it.each([
    ['removed', '已撤销下一期任务'],
    ['preserved', '下一期已有变更，已保留'],
  ] as const)('取消勾选后按数据源结果刷新并提示 %s', async (repeatUndo, message) => {
    const task: Task = { ...TASK, repeat: 'completion', completed: true, completedAt: '2026-02-13T16:05:00.000Z' };
    const reloadData = jest.fn();
    useWorkspaceStore.setState({ tasks: [task], reloadData });
    mockedTasksApi.update.mockResolvedValueOnce({ success: true, data: { ...task, repeatUndo } });
    await useWorkspaceStore.getState().toggleComplete(task.id);
    expect(reloadData).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(message);
    expect(useWorkspaceStore.getState().tasks[0]).toMatchObject({ completed: false, completedAt: null });
  });

  it('创建、编辑和重新加载保留原定月份与休息日规则，旧任务保持普通工作日', async () => {
    const details = {
      content: '', priority: 'none' as const, tags: [], date: '2026-09-30',
      repeat: 'yearly' as const, repeatMonth: 10, repeatAnchor: 1, restPolicy: 'previous' as const,
    };
    const store = useWorkspaceStore.getState();
    mockedTasksApi.create.mockResolvedValueOnce({ success: true, data: { ...TASK, ...details } });
    expect(await store.addTask('归档', null, details)).toMatchObject(details);
    expect(mockedTasksApi.create).toHaveBeenCalledWith({
      ...details, title: '归档', groupId: null, priority: 'NONE', repeat: 'YEARLY',
    });
    const update = { repeat: 'weekday' as const, legalWorkday: true, restPolicy: 'none' as const,
      repeatAnchor: null, repeatMonth: null };
    mockedTasksApi.update.mockResolvedValueOnce({ success: true, data: { ...TASK, ...update } });
    await store.updateTask(TASK.id, update);
    expect(mockedTasksApi.update).toHaveBeenCalledWith(TASK.id, { ...update, repeat: 'WEEKDAY' });
    mockedFetchPagedData.mockResolvedValueOnce([
      { ...TASK, ...update, repeat: 'WEEKDAY' }, { ...TASK, id: 'old', repeat: 'WEEKDAY' },
    ]);
    await store.reloadData({ groups: false, notifications: false });
    expect(useWorkspaceStore.getState().tasks).toMatchObject([
      update, { id: 'old', repeat: 'weekday', legalWorkday: false, restPolicy: 'none', repeatMonth: null },
    ]);
  });

  it('附件在写入确认后可见，失败可重试，其他编辑回滚时仍保留已保存的图片', async () => {
    useWorkspaceStore.setState({ tasks: [{ ...TASK, attachments: [] }] });
    const update = useWorkspaceStore.getState().updateTask;
    let failTitle!: () => void;
    mockedTasksApi.update.mockImplementationOnce(() => new Promise((_, reject) => {
      failTitle = () => reject(Error('offline'));
    }));
    const title = update(TASK.id, { title: '未确认的标题' });
    mockedTasksApi.update.mockRejectedValueOnce(Error('offline'));
    const first = update(TASK.id, { attachments: ['photo'] });
    expect(useWorkspaceStore.getState().tasks[0].attachments).toEqual([]);
    expect(await first).toBe(false);
    mockedTasksApi.update.mockResolvedValueOnce({ success: true, data: TASK });
    expect(await update(TASK.id, { attachments: ['photo'] })).toBe(true);
    failTitle();
    expect(await title).toBe(false);
    expect(useWorkspaceStore.getState().tasks[0]).toMatchObject({ title: TASK.title, attachments: ['photo'] });
    mockedTasksApi.update.mockResolvedValueOnce({ success: false, data: TASK });
    expect(await update(TASK.id, { attachments: [] })).toBe(false);
    expect(useWorkspaceStore.getState().tasks[0].attachments).toEqual(['photo']);
  });

  it('批量移入回收站仅更新成功项，撤销保留任务完成状态', async () => {
    const completed = { ...TASK, completed: true };
    const second = { ...TASK, id: 'task-2' };
    useWorkspaceStore.setState({ tasks: [completed, second] });
    const acknowledged = { success: true, data: completed };
    mockedTasksApi.update.mockResolvedValueOnce(acknowledged).mockRejectedValueOnce(new Error('offline'));
    const { setTasksTrashed } = useWorkspaceStore.getState();

    expect(await setTasksTrashed([TASK.id, second.id, TASK.id], true)).toEqual([TASK.id]);
    expect(useWorkspaceStore.getState().tasks[0]).toMatchObject({ completed: true, deleted: true });
    expect(useWorkspaceStore.getState().tasks[1]).toEqual(second);
    mockedTasksApi.update.mockResolvedValueOnce(acknowledged);
    expect(await setTasksTrashed([TASK.id], false)).toEqual([TASK.id]);
    expect(useWorkspaceStore.getState().tasks[0]).toMatchObject({ completed: true, deleted: false });
  });

  it('删除分组时应同步解除任务所属分组', async () => {
    useWorkspaceStore.setState({
      tasks: [TASK],
      groups: [{ id: 'group-1', label: '工作', color: '#3B82F6' }],
    });
    mockedGroupsApi.delete.mockResolvedValueOnce({ success: true, data: { id: 'group-1' } });

    await useWorkspaceStore.getState().deleteGroup('group-1');

    expect(useWorkspaceStore.getState().groups).toEqual([]);
    expect(useWorkspaceStore.getState().tasks[0]).toMatchObject({ groupId: null, group: '' });
  });

  it('reloadData 应规范化任务和通知类型', async () => {
    mockedFetchPagedData.mockImplementation(async (path) => {
      if (path === '/tasks?includeDeleted=true') return [{ ...TASK, priority: 'HIGH' }] as never[];
      return [
        { id: 'notice-1', message: '完成', type: 'SUCCESS', time: '', read: false },
      ] as never[];
    });
    mockedGroupsApi.list.mockResolvedValueOnce({
      success: true,
      data: [{ id: 'group-1', label: '工作', color: '#3B82F6' }],
    });

    await useWorkspaceStore.getState().reloadData();

    expect(useWorkspaceStore.getState().tasks[0].priority).toBe('high');
    expect(useWorkspaceStore.getState().notifications[0].type).toBe('success');
    expect(useWorkspaceStore.getState().loading).toBe(false);
  });

  it('静默刷新不触发加载指示，旧回复不会覆盖较新的版本或本地编辑', async () => {
    useWorkspaceStore.setState({ tasks: [TASK], hydrated: true });
    const reload = () => useWorkspaceStore.getState().reloadData({ silent: true, groups: false, notifications: false });
    let finish!: () => void;
    mockedFetchPagedData.mockImplementationOnce(() => new Promise(resolve => {
      finish = () => resolve([TASK] as never[]);
    }));
    const stale = reload();
    expect(useWorkspaceStore.getState().loading).toBe(false);
    mockedFetchPagedData.mockResolvedValueOnce([{ ...TASK, title: '来自其他设备' }]);
    await reload();
    finish();
    await stale;
    expect(useWorkspaceStore.getState().tasks[0].title).toBe('来自其他设备');
    mockedFetchPagedData.mockResolvedValueOnce([TASK]);
    const pending = reload();
    useWorkspaceStore.setState({ tasks: [{ ...TASK, title: '本地编辑' }] });
    await expect(pending).rejects.toThrow('Local edits');
    expect(useWorkspaceStore.getState().tasks[0].title).toBe('本地编辑');
    expect(mockedGroupsApi.list).not.toHaveBeenCalled();
  });

  it('clearAll 应清空所有工作区数据', () => {
    useWorkspaceStore.setState({
      tasks: [TASK],
      groups: [{ id: 'group-1', label: '工作', color: '#3B82F6' }],
      notifications: [{ id: 'notice-1', message: '完成', type: 'success', time: '', read: false }],
      loading: true,
    });

    useWorkspaceStore.getState().clearAll();

    expect(useWorkspaceStore.getState()).toMatchObject({
      tasks: [],
      groups: [],
      notifications: [],
      loading: false,
    });
  });
});
