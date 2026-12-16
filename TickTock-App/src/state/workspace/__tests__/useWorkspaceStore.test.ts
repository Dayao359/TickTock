import { groupsApi } from '@/features/tasks/api/groupsApi';
import { tasksApi } from '@/features/tasks/api/tasksApi';
import { fetchPagedData } from '@/shared/api/pagination';
import type { Task } from '@/shared/types';
import { getTodayStr } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';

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
