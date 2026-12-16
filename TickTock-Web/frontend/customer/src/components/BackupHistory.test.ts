import { act, createElement, Fragment } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useBackupHistory } from './BackupHistory';

const mocks = vi.hoisted(() => ({
  account: 'alice', local: false, get: vi.fn(), post: vi.fn(), reload: vi.fn(),
}));
vi.mock('../api/client', () => ({ activeSession: () => ({ id: mocks.account }), apiClient: mocks }));
vi.mock('../mobile/workspace', () => ({ useWorkspace: () => ({ profileId: mocks.local ? 'local' : undefined }) }));
vi.mock('../store/AuthStore', () => ({ useAuth: () => ({
  isAuthenticated: true, user: { id: 'alice', email: 'alice@example.test' },
}) }));
vi.mock('../store/TaskStore', () => ({ useTaskStore: () => ({ reloadData: mocks.reload }) }));

const history = {
  success: true,
  data: { enabled: true, retentionDays: 14, versions: [{
    id: 'snapshot', createdAt: '2026-01-15T10:00:00Z', kind: 'daily',
    counts: { tasks: 9, groups: 2, habits: 1, countdowns: 2, focusSessions: 3, notifications: 1, images: 3 },
  }] },
};
function Entry() {
  const { option, dialog } = useBackupHistory();
  return createElement(Fragment, null,
    option && createElement('button', { onClick: option.select }, option.label), dialog);
}
let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  mocks.account = 'alice';
  mocks.local = false;
  mocks.get.mockReset().mockResolvedValue(history);
  mocks.post.mockReset().mockResolvedValue({ success: true });
  mocks.reload.mockReset().mockResolvedValue(undefined);
  node = document.createElement('div');
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
const mount = () => act(async () => root.render(createElement(Entry)));
const click = (text: string) => act(async () => {
  const button = Array.from(node.querySelectorAll('button')).find(item => item.textContent === text);
  expect(button, text).toBeTruthy();
  button!.click();
});

it('hides the entry for local workspaces without contacting the account server', async () => {
  mocks.local = true;
  await mount();
  expect(mocks.get).not.toHaveBeenCalled();
  expect(node.textContent).toBe('');
});

it.each([{ data: { enabled: false } }, { success: false }, '<html>404</html>'])(
  'ignores unsupported server metadata %j', async reply => {
    mocks.get.mockResolvedValueOnce(reply);
    await mount();
    expect(node.textContent).toBe('');
  });

it('keeps manual backups separate from restore and requires an explicit second confirmation', async () => {
  await mount();
  expect(mocks.get).toHaveBeenCalledWith('/backups', expect.objectContaining({ workspaceId: 'alice', silent: true }));
  await click('备份历史与恢复');
  expect(node.textContent).toContain('14 天');
  expect(node.textContent).toContain('任务 9');
  await click('立即备份');
  expect(mocks.post).toHaveBeenCalledWith('/backups', undefined, expect.anything());
  expect(mocks.reload).not.toHaveBeenCalled();
  await click('恢复');
  expect(node.textContent).toContain('覆盖所有设备');
  expect(node.textContent).toContain('alice@example.test');
  await click('取消');
  expect(mocks.post).toHaveBeenCalledTimes(1);
  await click('恢复');
  await click('确认覆盖并恢复');
  expect(mocks.post).toHaveBeenLastCalledWith('/backups/snapshot/restore', { confirm: true },
    expect.objectContaining({ workspaceId: 'alice' }));
  expect(mocks.reload).toHaveBeenCalledTimes(1);
  expect(mocks.get).toHaveBeenCalledTimes(3);
  expect(node.textContent).toContain('已恢复');
});

it('does not claim success or reload data when the server rejects the restore', async () => {
  mocks.post.mockRejectedValueOnce({ isAxiosError: true, response: { status: 429 } });
  await mount();
  await click('备份历史与恢复');
  await click('恢复');
  await click('确认覆盖并恢复');
  expect(node.textContent).toContain('操作次数已达上限');
  expect(node.textContent).not.toContain('已恢复');
  expect(mocks.reload).not.toHaveBeenCalled();
});

it('does not submit an old confirmation into a new account', async () => {
  await mount();
  await click('备份历史与恢复');
  await click('恢复');
  mocks.account = 'bob';
  await click('确认覆盖并恢复');
  expect(mocks.post).not.toHaveBeenCalled();
});
