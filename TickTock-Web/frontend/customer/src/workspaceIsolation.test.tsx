import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accountKey } from '../../endpoints';
import CountdownTimer from './pages/CountdownTimer';
import { WorkspaceSettings } from './mobile/MobileSettings';

const state = vi.hoisted(() => ({
  user: { id: 'account', name: 'User', email: 'user@example.org' },
  api: { get: vi.fn() },
  backups: vi.fn(),
  local: { get: vi.fn() },
  profile: { id: '2bd4f185-e36c-46cd-940b-3170f8dadf71', name: 'Local', avatar: 'tt-avatar:2:3' },
  offline: false,
  authenticated: true,
}));

vi.mock('./store/AuthStore', () => ({ useAuth: () => ({ user: state.user, isAuthenticated: state.authenticated }) }));
vi.mock('./store/TaskStore', () => ({ useTaskStore: () => ({ reloadData: vi.fn() }) }));
vi.mock('./api/client', () => ({
  activeSession: () => state.authenticated ? { id: state.user.id } : undefined,
  apiClient: { get: (path: string, options: unknown) => path === '/backups'
    ? state.backups(path, options) : state.api.get(path, options) },
}));
vi.mock('./mobile/workspace', () => ({
  useWorkspace: () => state.offline ? { client: state.local, profileId: state.profile.id } : { client: state.api },
}));
vi.mock('./mobile/local/storage', async original => ({
  ...(await original<typeof import('./mobile/local/storage')>()),
  listProfiles: async () => [state.profile],
  readArchive: async () => ({
    format: 'TickTock', version: 1, profile: state.profile, records: [], images: [], preferences: {},
    receipts: { private: { saved: 'yesterday' } },
  }),
}));

let root: Root;
let container: HTMLElement;
beforeEach(() => {
  state.offline = false;
  state.authenticated = true;
  state.user.id = 'account';
  state.api.get.mockReset();
  state.backups.mockReset().mockResolvedValue({ success: false });
  state.local.get.mockReset();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const allowed = { enabled: true, used: 0, limit: null, remaining: null };
const community = {
  plan: 'community', status: 'community', validFrom: null, expiresAt: null,
  features: { personal: allowed, offline: allowed, sync: allowed, import: allowed, export: allowed },
};
const expired = { ...community, plan: 'sample', status: 'expired', expiresAt: '2025-03-01T00:00:00.000Z' };
const settings = (desktop: boolean) => act(async () => {
  root.render(<MemoryRouter><WorkspaceSettings dataOnly={desktop} /></MemoryRouter>);
});

it.each([true, false])('displays server-provided dates and limits without requiring a plan catalog, desktop=%s', async desktop => {
  const validFrom = '2020-01-01T00:00:00Z', expiresAt = '2100-01-01T00:00:00Z';
  state.api.get.mockResolvedValue({ success: true, data: {
    plan: 'sample', status: 'active', validFrom, expiresAt,
    features: {
      ...community.features,
      limited: { enabled: true, used: 2, limit: 3, remaining: 1 },
      unlimited: { ...allowed, used: 4 },
      unavailable: { ...allowed, enabled: false },
    },
  } });
  await settings(desktop);
  expect(state.api.get).toHaveBeenCalledWith('/entitlements', expect.anything());
  const panel = container.querySelector('.prefs-entitlements')!;
  expect(panel.textContent).toContain('sample · 已生效');
  expect([...panel.querySelectorAll('time')].map(el => el.dateTime)).toEqual([validFrom, expiresAt]);
  expect([...panel.querySelectorAll('dt')].map(el => el.textContent)).toEqual(['limited', 'unlimited', 'unavailable']);
  expect(panel.textContent).toContain('已用 2 / 3 · 剩余 1');
  expect(panel.textContent).toContain('已用 4 · 不限额');
  expect(panel.textContent).toContain('未启用');
});

it('does not request account metadata while signed out, in local mode, or disconnected', async () => {
  state.authenticated = false;
  await settings(false);
  expect(container.textContent).not.toContain('账号权益');
  state.authenticated = true;
  state.offline = true;
  await settings(false);
  expect(container.textContent).not.toContain('账号权益');
  state.offline = false;
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await settings(false);
  expect(state.api.get).not.toHaveBeenCalled();
  expect(state.local.get).not.toHaveBeenCalled();
  expect(state.backups).not.toHaveBeenCalled();
  online.mockReturnValue(true);
  state.api.get.mockResolvedValue({ success: true, data: community });
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect(container.textContent).toContain('社区版');
  expect(container.textContent).toContain('无到期日');
});

it.each([true, false])('opens server history in the data menu, desktop=%s', async desktop => {
  state.api.get.mockResolvedValue({ success: true, data: community });
  state.backups.mockResolvedValue({ success: true, data: { enabled: true, retentionDays: 7, versions: [] } });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  await settings(desktop);
  const data = [...container.querySelectorAll<HTMLButtonElement>('.prefs-row')].find(b => b.textContent?.includes('数据模式与备份'));
  await act(async () => data!.click());
  const entry = [...container.querySelectorAll<HTMLButtonElement>('[role=menuitem]')].find(b => b.textContent?.includes('备份历史与恢复'));
  await act(async () => entry!.click());
  expect(container.querySelector('.backup-history')?.textContent).toContain('7 天');
});

it('does not render a reply from a previous account even when cancellation is ignored', async () => {
  let finish: (value: unknown) => void;
  state.api.get.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ success: true, data: community });
  await settings(false);
  state.user.id = 'another';
  await settings(false);
  expect(state.api.get.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => finish({ success: true, data: expired }));
  expect(container.textContent).toContain('社区版');
  expect(container.textContent).not.toContain('sample');
});

it('keeps the backup controls available when the lookup fails or the response is malformed', async () => {
  state.api.get.mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce({ success: true, data: { features: {} } })
    .mockResolvedValueOnce({ success: true, data: community });
  await settings(true);
  for (let round = 0; round < 2; round++) {
    expect(container.textContent).toContain('暂时无法查询权益');
    expect(container.querySelector<HTMLButtonElement>('.prefs-row')?.disabled).toBe(false);
    await act(async () => container.querySelector<HTMLButtonElement>('.prefs-entitlements button')!.click());
  }
  expect(container.textContent).toContain('社区版');
});

it('checks the server again when an active period expires', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse(expired.expiresAt) - 1000);
  state.api.get.mockResolvedValueOnce({ success: true, data: { ...expired, status: 'active' } })
    .mockResolvedValueOnce({ success: true, data: expired });
  await settings(false);
  expect(container.textContent).toContain('已生效');
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(container.textContent).toContain('已过期');
});

it('clears empty countdown results for only the current account, never using an unbound cache', async () => {
  const current = 'ticktock_countdowns/' + accountKey(state.user.id);
  const other = 'ticktock_countdowns/' + accountKey('another');
  const previous = JSON.stringify([{ id: 'before', title: 'Before', targetDate: '2026-01-01', color: '#333333' }]);
  localStorage.setItem(current, previous);
  localStorage.setItem('ticktock_countdowns', previous);
  localStorage.setItem(other, previous);
  state.api.get.mockResolvedValue({ data: [] });
  await act(async () => root.render(<CountdownTimer />));
  expect(localStorage.getItem(current)).toBe('[]');
  expect(localStorage.getItem(other)).toBe(previous);
  expect(localStorage.getItem('ticktock_countdowns')).toBe(previous);
});

it.each([true, false])('exports the correct desktop workspace, offline=%s', async offline => {
  state.offline = offline;
  state.api.get.mockImplementation(async path => path === '/entitlements' ? { success: true, data: expired } : { data: {
    accountId: state.user.id, profile: { ...state.profile, name: 'Cloud' }, records: [],
  } });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  let exported: Blob;
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL(blob: Blob) { exported = blob; return 'blob:test'; }
    static revokeObjectURL() {}
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await act(async () => root.render(<MemoryRouter><WorkspaceSettings dataOnly /></MemoryRouter>));
  if (!offline) expect(container.textContent).toContain('已过期');
  await act(async () => container.querySelector<HTMLButtonElement>('.prefs-row')!.click());
  await act(async () => container.querySelector<HTMLButtonElement>('[role=menuitem]')!.click());
  expect(download).toHaveBeenCalledOnce();
  if (offline) expect(state.api.get).not.toHaveBeenCalled();
  else expect(state.api.get).toHaveBeenCalledWith('/local-sync/backup', expect.anything());
  const json = await new Promise<string>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(exported);
  });
  const backup = JSON.parse(json);
  expect(backup.profile.name).toBe(offline ? 'Local' : 'Cloud');
  expect(backup).not.toHaveProperty('receipts');
});
