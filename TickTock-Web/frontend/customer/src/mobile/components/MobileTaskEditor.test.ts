import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CustomerTask } from '@ticktock/shared-types/customer';
import { MobileTaskEditor, TaskInputDialog } from './MobileTaskEditor';
import MobileTasks from '../pages/MobileTasks';

const store = vi.hoisted(() => ({
  tasks: [] as CustomerTask[],
  groups: [] as { id: string; label: string; color: string }[],
  hydrated: false,
  saveTask: vi.fn(),
  addTask: vi.fn(),
  addGroup: vi.fn(),
  getTasksByFilter: vi.fn((): CustomerTask[] => []),
}));
vi.mock('../../store/TaskStore', () => ({ useTaskStore: () => store }));
vi.mock('../../store/AuthStore', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../workspace', () => ({ useWorkspace: () => ({ profileId: 'test' }) }));
vi.mock('./WorkspacePhotos', () => ({ WorkspacePicture: () => null }));

const task: CustomerTask = {
  id: 'a', title: '年度任务', date: '2028-01-01', content: '说明', priority: 'none',
  group: '', groupId: null, tags: ['_quadrant:q2', '复盘'], repeat: 'yearly',
  repeatAnchor: 1, reminder: '2028-01-01T01:00:00.000Z', scheduleZone: 'Asia/Shanghai',
  reminderFired: true, completed: false, deleted: false, pinned: false, createdAt: '', subtasks: [],
};
let root: Root;
let node: HTMLDivElement;
const close = vi.fn();
const open = (taskId: string) => act(async () => {
  root.render(createElement(MobileTaskEditor, { taskId, onClose: close }));
});
function click(selector: string) {
  const button = node.querySelector<HTMLButtonElement>(selector);
  expect(button, selector).toBeTruthy();
  return act(async () => { button!.click(); });
}
function edit(selector: string, text: string) {
  const input = node.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!;
  return act(async () => {
    descriptor.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  store.tasks = [task];
  store.groups = [];
  store.getTasksByFilter.mockReset().mockReturnValue([]);
  store.hydrated = true;
  store.saveTask.mockReset().mockResolvedValue(true);
  store.addTask.mockReset().mockResolvedValue(task);
  store.addGroup.mockReset().mockResolvedValue(true);
  close.mockClear();
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  node.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('waits for restored tasks before initializing the editor, then uses the task timezone and legacy priority', async () => {
  store.tasks = [];
  store.hydrated = false;
  await open(task.id);
  expect(node.querySelector('.task-title')).toBeNull();
  store.tasks = [task];
  store.hydrated = true;
  await open(task.id);
  expect(node.querySelector<HTMLInputElement>('.task-title')?.value).toBe(task.title);
  expect(node.textContent).toContain('每年 · 09:00');
  expect(node.textContent).not.toContain('_quadrant:');
  expect(node.querySelector('.prefs-value')?.textContent).toBe('中');
  await click('.task-time > button');
  await click('[aria-label="2028-01-02"]');
  await click('.task-editor > footer button');
  expect(store.saveTask).toHaveBeenCalledWith(task.id, {
    date: '2028-01-02', reminder: '2028-01-02T01:00:00.000Z', reminderFired: false, repeatAnchor: null,
  });
});

it('applies remote changes to a clean editor without replacing or submitting a pending draft', async () => {
  await open(task.id);
  store.tasks = [{ ...task, title: '远端标题' }];
  await open(task.id);
  expect(node.querySelector<HTMLInputElement>('.task-title')?.value).toBe('远端标题');
  await edit('.task-title', '本地草稿');
  store.tasks = [{ ...task, title: '其他设备' }];
  await open(task.id);
  expect(node.querySelector<HTMLInputElement>('.task-title')?.value).toBe('本地草稿');
  await act(async () => { await vi.advanceTimersByTimeAsync(600); });
  expect(store.saveTask.mock.calls).toEqual([[task.id, { title: '本地草稿' }]]);
});

it('flushes edits on history back and isolates the next task without a stale write on unmount', async () => {
  store.tasks.push({ ...task, id: 'b', title: '第二项' });
  await open('a');
  await edit('.task-title', '修改');
  await act(async () => { window.dispatchEvent(new PopStateEvent('popstate')); });
  await open('b');
  expect(node.querySelector<HTMLInputElement>('.task-title')?.value).toBe('第二项');
  await act(async () => { await vi.advanceTimersByTimeAsync(600); });
  expect(store.saveTask.mock.calls).toEqual([['a', { title: '修改' }]]);
});

it('queues fast edits behind the outstanding save and keeps the form open for retry', async () => {
  let release: (success: boolean) => void;
  store.saveTask.mockImplementationOnce(() => new Promise<boolean>(resolve => { release = resolve; }));
  await open(task.id);
  await edit('.task-title', '先修改');
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  await edit('.task-title', '再修改');
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(store.saveTask).toHaveBeenCalledTimes(1);
  store.saveTask.mockResolvedValueOnce(false);
  await act(async () => { release(true); });
  expect(store.saveTask).toHaveBeenLastCalledWith(task.id, { title: '再修改' });
  expect(node.querySelector('[role=alert]')?.textContent).toContain('自动保存失败');
  expect(close).not.toHaveBeenCalled();
  await click('.task-editor > footer button');
  expect(store.saveTask).toHaveBeenCalledTimes(3);
  expect(close).toHaveBeenCalledOnce();
});

it('returns from full editing to quick creation with the draft intact and saves only once', async () => {
  await act(async () => {
    root.render(createElement(TaskInputDialog, {
      action: { kind: 'createTask', origin: new DOMRect(240, 500, 56, 56) }, onClose: close,
    }));
  });
  await edit('#quick-task-name', '新任务');
  await click('.task-quick-pair > .task-primary');
  await edit('textarea', '详细记录');
  await click('.task-editor > header button');
  await act(async () => { await vi.advanceTimersByTimeAsync(800); });
  expect(store.saveTask).not.toHaveBeenCalled();
  expect(store.addTask).not.toHaveBeenCalled();
  await click('.task-quick-pair > .task-primary:last-child');
  expect(store.addTask).toHaveBeenCalledOnce();
  expect(store.addTask).toHaveBeenCalledWith('新任务', '', expect.objectContaining({ content: '详细记录', tags: ['_quadrant:q4'] }));
  expect(close).toHaveBeenCalledOnce();
});

const openNewList = () => act(async () => {
  root.render(createElement(TaskInputDialog, {
    action: { kind: 'createList', origin: new DOMRect(240, 500, 56, 56) }, onClose: close,
  }));
});

it('labels the new list input and creates a trimmed list only when a name is entered', async () => {
  await openNewList();
  const field = node.querySelector<HTMLInputElement>('#quick-task-name')!;
  expect(field.labels?.[0]?.textContent).toBe('清单名称');
  const actions = node.querySelectorAll<HTMLButtonElement>('.task-quick-list-actions > button');
  expect(Array.from(actions, button => button.textContent)).toEqual(['取消', '创建']);
  await edit('#quick-task-name', '  ');
  expect(actions[1].disabled).toBe(true);
  await edit('#quick-task-name', '  周末计划  ');
  await click('.task-quick-list-actions > button:last-child');
  expect(store.addGroup.mock.calls).toEqual([['周末计划']]);
  expect(close).toHaveBeenCalledOnce();
});

it.each(['.task-quick-bar [aria-label="关闭"]', '.task-quick-list-actions > button:first-child'])(
  'dismisses new list creation without persisting the draft via %s', async selector => {
    await openNewList();
    await edit('#quick-task-name', '草稿');
    await click(selector);
    expect(store.addGroup).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  },
);

it('does not retain a quick dialog or persist the draft when history leaves the originating filter', async () => {
  const show = (activeFilter: string) => act(async () => {
    root.render(createElement(MobileTasks, { activeFilter, query: '', onQueryChange: vi.fn(), onOpenTask: vi.fn(), onFocus: vi.fn(), onFilter: vi.fn() }));
  });
  await show('today');
  await click('.task-fab');
  await edit('#quick-task-name', '临时任务');
  await show('done');
  await act(async () => { await vi.advanceTimersByTimeAsync(600); });
  expect(document.querySelector('dialog[open]')).toBeNull();
  expect(store.saveTask).not.toHaveBeenCalled();
  expect(store.addTask).not.toHaveBeenCalled();
});

it('retains selected weekdays and the reminder timezone through schedule editing', async () => {
  store.tasks = [{ ...task, repeat: 'weekly', repeatDays: 10 }];
  await open(task.id);
  await click('.task-time > button:last-child');
  expect(node.querySelectorAll('.task-weekdays [aria-pressed="true"]')).toHaveLength(2);
  expect(node.querySelector('.task-schedule')?.textContent).toContain('09:00');
  await click('.task-weekdays [aria-label="周五"]');
  await click('.task-schedule .task-primary');
  await click('.task-editor > footer button');
  expect(store.saveTask.mock.calls).toEqual([[task.id, { repeatDays: 42 }]]);
});

it('keeps search outside the scrolling rows and clears it when starting a Today task', async () => {
  const onQueryChange = vi.fn();
  store.getTasksByFilter.mockReturnValue([task, { ...task, id: 'b', title: '其他', tags: [] }]);
  await act(async () => {
    root.render(createElement(MobileTasks, {
      activeFilter: 'today', query: '复盘', onQueryChange, onOpenTask: vi.fn(), onFocus: vi.fn(), onFilter: vi.fn(),
    }));
  });
  expect(node.querySelector<HTMLInputElement>('.task-search input')?.value).toBe('复盘');
  expect(node.querySelector('.task-scroller input')).toBeNull();
  expect(node.querySelectorAll('.task-scroller .mobile-task-card')).toHaveLength(1);
  expect(node.querySelector('.mobile-task-card')?.textContent).toContain(task.title);
  await click('.task-fab');
  expect(onQueryChange).toHaveBeenCalledWith('');
});

it('ignores the shared query in list details and shows reminders and repeats even without a date', async () => {
  store.groups = [{ id: 'g1', label: '工作', color: '#34756b' }];
  store.getTasksByFilter.mockReturnValue([{ ...task, groupId: 'g1', date: '' }]);
  await act(async () => {
    root.render(createElement(MobileTasks, {
      activeFilter: 'g1', query: '不匹配', onQueryChange: vi.fn(), onOpenTask: vi.fn(), onFocus: vi.fn(), onFilter: vi.fn(),
    }));
  });
  expect(node.querySelector('.task-search')).toBeNull();
  expect(node.querySelector('.mobile-task-card')?.textContent).toContain(task.title);
  expect(node.querySelector('.mobile-task-card [aria-label="重复频率"]')).toBeTruthy();
  expect(node.querySelector('.mobile-task-card [aria-label="任务提醒"]')).toBeTruthy();
  expect(node.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('0');
});
