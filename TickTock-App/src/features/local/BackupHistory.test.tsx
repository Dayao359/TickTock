import { useState } from 'react';
import { View } from 'react-native';
import { act, fireEventAsync, render } from '@testing-library/react-native';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { apiClient } from '@/shared/api/client';
import { bindRefresh } from '@/state/workspace/live';
import { selectWorkspace } from './context';
import DataModeMenu from './DataModeMenu';

jest.mock('./database', () => ({ profiles: async () => [] }));
jest.mock('./accountBackup', () => ({}));
jest.mock('./backup', () => ({}));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('./BackupImportDialog', () => ({}));
jest.mock('@/shared/api/client', () => ({ apiClient: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('@/shared/components/ui/AnchoredMenu', () => ({
  AnchoredMenu: ({ children }: { children: (height: number) => React.ReactNode }) => children(48),
}));

const version = {
  id: 'id/one', kind: 'daily', createdAt: '2026-12-15T01:02:03Z',
  counts: { tasks: 4, groups: 2, habits: 3, countdowns: 1, focusSessions: 8, notifications: 0, images: 6 },
};
const history = { enabled: true, retentionDays: 14, versions: [version] };
const get = jest.mocked(apiClient.get);
const post = jest.mocked(apiClient.post);

function Settings() {
  const [open, setOpen] = useState(false);
  return <DataModeMenu open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} />;
}
beforeEach(() => {
  jest.spyOn(View.prototype, 'measure').mockImplementation(callback => callback(0, 0, 200, 48, 20, 100));
  selectWorkspace(null);
  useAuthStore.setState({
    user: { id: 'account', email: 'user@example.test', name: '用户' }, localId: null,
    loading: false, isAuthenticated: true, privacyAccepted: true, syncPending: false,
  });
  get.mockReset().mockResolvedValue({ success: true, data: history });
  post.mockReset().mockResolvedValue({ success: true });
});
afterEach(() => {
  jest.restoreAllMocks();
  selectWorkspace(null);
});
async function openMenu() {
  const screen = render(<Settings />);
  expect(get).not.toHaveBeenCalled();
  await fireEventAsync.press(screen.getByLabelText('数据模式与备份'));
  return screen;
}
async function openHistory() {
  const screen = await openMenu();
  await fireEventAsync.press(await screen.findByLabelText('备份历史'));
  return screen;
}

test.each(['local', 'logged out', 'unsupported', 'disabled', 'invalid'])('hides history on %s, keeping portable backups available', async mode => {
  if (mode === 'local') {
    selectWorkspace('local');
    useAuthStore.setState({ localId: 'local', isAuthenticated: false });
  } else if (mode === 'logged out') useAuthStore.setState({ isAuthenticated: false });
  else if (mode === 'unsupported') get.mockRejectedValueOnce({ response: { status: 404 } });
  else if (mode === 'disabled') get.mockResolvedValueOnce({ success: true, data: { enabled: false } });
  else get.mockResolvedValueOnce({ success: true, data: { enabled: true, versions: [{}] } });
  const screen = await openMenu();
  expect(screen.getByText('导入本地备份')).toBeTruthy();
  expect(screen.getByText('导出本地备份')).toBeTruthy();
  expect(screen.queryByLabelText('备份历史')).toBeNull();
  if (mode === 'local' || mode === 'logged out') expect(get).not.toHaveBeenCalled();
  else expect(get).toHaveBeenCalledWith('/backups', { silent: true });
});

test('manual backup posts an empty body once and shows the new history', async () => {
  const screen = await openHistory();
  expect(screen.getByText(/保留 14 天/)).toBeTruthy();
  expect(screen.getByText(/任务 4 .*图片 6/)).toBeTruthy();
  get.mockResolvedValueOnce({ success: true, data: { ...history, versions: [{ ...version, kind: 'manual' }] } });
  let finish!: () => void;
  post.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ success: true }); }));
  await fireEventAsync.press(screen.getByText('立即备份'));
  await fireEventAsync.press(screen.getByText('立即备份'));
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/backups', undefined, expect.any(Object));
  await act(async () => finish());
  expect(screen.getByText(/手动备份/)).toBeTruthy();
});

test('cancel remains safe; explicit confirmation restores the exact version and queues catch-up', async () => {
  const refresh = jest.fn();
  const unbind = bindRefresh(refresh);
  const screen = await openHistory();
  await fireEventAsync.press(screen.getByText('恢复此版本'));
  expect(screen.getByText(/所有已连接设备/)).toBeTruthy();
  expect(screen.getByText(/安全备份/)).toBeTruthy();
  await fireEventAsync.press(screen.getByText('我已了解风险，继续'));
  await fireEventAsync.press(screen.getByText('取消'));
  expect(post).not.toHaveBeenCalled();
  await fireEventAsync.press(screen.getByText('恢复此版本'));
  expect(screen.queryByText('确认覆盖并恢复')).toBeNull();
  await fireEventAsync.press(screen.getByText('我已了解风险，继续'));
  await fireEventAsync.press(screen.getByText('确认覆盖并恢复'));
  expect(post).toHaveBeenCalledWith('/backups/id%2Fone/restore', { confirm: true }, expect.any(Object));
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledTimes(2);
  unbind();
});

test('a stale confirmation cannot restore a version into the next workspace', async () => {
  const screen = await openHistory();
  await fireEventAsync.press(screen.getByText('恢复此版本'));
  await fireEventAsync.press(screen.getByText('我已了解风险，继续'));
  selectWorkspace(null);
  await fireEventAsync.press(screen.getByText('确认覆盖并恢复'));
  expect(post).not.toHaveBeenCalled();
  act(() => useAuthStore.setState({ user: { id: 'other', name: '其他', email: 'other@example.test' } }));
  expect(screen.queryByText('确认覆盖并恢复')).toBeNull();
});
