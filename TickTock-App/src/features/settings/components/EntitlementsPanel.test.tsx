import { act, fireEvent, render } from '@testing-library/react-native';
import { apiClient } from '@/shared/api/client';
import { useAuthStore } from '@/state/auth/useAuthStore';
import EntitlementsPanel from './EntitlementsPanel';

let mockConnected = true;
jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: () => ({ isConnected: mockConnected, isInternetReachable: mockConnected }),
}));
jest.mock('@/shared/api/client', () => ({ apiClient: { get: jest.fn() } }));
jest.mock('@/features/local/database', () => ({}));
jest.mock('@/state/workspace/useWorkspaceStore', () => ({}));

const get = jest.mocked(apiClient.get);
const account = { id: 'account', email: 'a@example.test', name: 'A' };
const unlimited = { enabled: true, limit: null, used: 0, remaining: null };
const community = {
  success: true,
  data: {
    plan: 'community', status: 'community', validFrom: null, expiresAt: null,
    features: { personal: unlimited, sync: unlimited, import: unlimited, export: unlimited, offline: unlimited },
  },
};

beforeEach(() => {
  mockConnected = true;
  get.mockReset().mockResolvedValue(community);
  useAuthStore.setState({
    loading: false, privacyAccepted: true, isAuthenticated: true, localId: null, user: account,
  });
});

it('skips local, signed-out and offline requests, and loads when the device reconnects', async () => {
  useAuthStore.setState({ localId: 'local', isAuthenticated: false });
  const screen = render(<EntitlementsPanel dark={false} />);
  expect(screen.queryByText('账号权益')).toBeNull();
  act(() => useAuthStore.setState({ localId: null }));
  expect(screen.queryByText('账号权益')).toBeNull();
  mockConnected = false;
  act(() => useAuthStore.setState({ isAuthenticated: true }));
  expect(screen.getByText('联网后查看权益')).toBeTruthy();
  expect(get).not.toHaveBeenCalled();
  mockConnected = true;
  screen.rerender(<EntitlementsPanel dark />);
  expect(await screen.findByText('社区版')).toBeTruthy();
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith('/entitlements', expect.objectContaining({ handleNotFoundLocally: true }));
  expect(screen.queryByText(/personal|import|export|sync|offline/)).toBeNull();
});

it('shows server-defined status, validity and available quotas and can refresh after expiry', async () => {
  const details = {
    ...community.data, plan: 'example', status: 'active', validFrom: '2026-01-01T00:00:00.000Z',
    expiresAt: '2027-01-01T00:00:00.000Z',
    features: {
      ...community.data.features,
      sample: { enabled: true, limit: 8, used: 3, remaining: 5 },
      extra: unlimited, hidden: { ...unlimited, enabled: false },
    },
  };
  get.mockResolvedValueOnce({ success: true, data: details }).mockResolvedValueOnce({
    success: true, data: { ...community.data, plan: 'basic', status: 'expired' },
  });
  const screen = render(<EntitlementsPanel dark />);
  expect(await screen.findByText('example · 已生效')).toBeTruthy();
  expect(screen.getByText(/^生效时间/)).toBeTruthy();
  expect(screen.getByText(/^到期时间/)).toBeTruthy();
  expect(screen.getByText('sample · 已用 3 / 8，剩余 5')).toBeTruthy();
  expect(screen.getByText('extra · 不限额')).toBeTruthy();
  expect(screen.getByText('hidden · 未启用')).toBeTruthy();
  fireEvent.press(screen.getByText('刷新'));
  expect(await screen.findByText(/已过期/)).toBeTruthy();
  expect(screen.queryByText(/sample/)).toBeNull();
});

it('drops stale responses when the account changes', async () => {
  let resolve!: (value: unknown) => void;
  get.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
  const screen = render(<EntitlementsPanel dark={false} />);
  act(() => useAuthStore.setState({ user: { ...account, id: 'other' } }));
  expect(await screen.findByText('社区版')).toBeTruthy();
  expect(get.mock.calls[0][1]?.signal?.aborted).toBe(true);
  await act(async () => resolve({ success: true, data: { ...community.data, plan: 'stale' } }));
  expect(screen.queryByText(/stale/)).toBeNull();
  expect(screen.getByText('社区版')).toBeTruthy();
  act(() => useAuthStore.setState({ isAuthenticated: false }));
  expect(screen.queryByText('社区版')).toBeNull();
});

it('isolates network errors and unexpected responses and allows a retry', async () => {
  get.mockRejectedValueOnce(Error('unavailable')).mockResolvedValueOnce({ success: true, data: { plan: 'invalid' } });
  const screen = render(<EntitlementsPanel dark={false} />);
  expect(await screen.findByText('暂时无法获取权益')).toBeTruthy();
  fireEvent.press(screen.getByText('重试'));
  expect(await screen.findByText('暂时无法获取权益')).toBeTruthy();
  expect(useAuthStore.getState().user).toEqual(account);
  fireEvent.press(screen.getByText('重试'));
  expect(await screen.findByText('社区版')).toBeTruthy();
});
