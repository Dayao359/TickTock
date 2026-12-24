import { Text } from 'react-native';
import { Stack } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import RootLayout from '../../../app/_layout';
import Index from '../../../app/index';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { syncFocusAlarm } from '@/features/focus/focusAlarm';

jest.unmock('expo-router');
jest.mock('../../../global.css', () => ({}));
jest.mock('@/features/auth/api/authApi', () => ({ authApi: { logout: jest.fn().mockResolvedValue(undefined) } }));
jest.mock('@/features/local/database', () => ({ setMode: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/shared/hooks/useSocket', () => ({ useSocket: jest.fn() }));
jest.mock('@/features/settings/components/UpdateOverlay', () => () => null);
jest.mock('@/features/settings/components/StartupUpdate', () => () => null);
jest.mock('@/features/local/reminders', () => ({ reconcileReminders: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/features/local/timer', () => ({ readTimer: jest.fn().mockResolvedValue(null) }));
jest.mock('@/features/focus/accountTimer', () => ({
  readAccountTimer: jest.fn().mockResolvedValue(null),
  uploadFocusRecords: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/features/focus/focusAlarm', () => ({ syncFocusAlarm: jest.fn().mockResolvedValue(undefined) }));

const routes = {
  _layout: RootLayout,
  index: Index,
  '(workspace)/_layout': () => <Stack />,
  '(workspace)/tasks': () => <Text>工作区</Text>,
  '(auth)/_layout': () => <Stack />,
  '(auth)/login': () => <Text>登录入口</Text>,
  privacy: () => <Text>隐私正文</Text>,
  'task/[id]': () => null,
  'data-mode': () => null,
  about: () => null,
};

beforeEach(() => {
  jest.mocked(syncFocusAlarm).mockClear();
  useAuthStore.setState({ verifySession: jest.fn(), loading: false, syncPending: false, privacyAccepted: true });
  useWorkspaceStore.setState({ reloadData: jest.fn().mockResolvedValue(undefined) });
});

it.each(['account', 'local'])('returns to login on %s logout', async (mode) => {
  useAuthStore.setState({
    user: { id: 'fixture', email: 'fixture@example.test', name: '测试' },
    isAuthenticated: mode === 'account',
    localId: mode === 'local' ? 'fixture' : null,
  });
  const app = renderRouter(routes, { initialUrl: '/tasks' });
  expect(await screen.findByText('工作区')).toBeTruthy();
  await act(async () => useAuthStore.getState().logout());
  expect(await screen.findByText('登录入口')).toBeTruthy();
  expect(app.getPathname()).toBe('/login');
  expect(syncFocusAlarm).toHaveBeenCalledWith(null, { dismiss: true });
});

it('keeps the privacy link accessible when signed out', async () => {
  useAuthStore.setState({ user: null, isAuthenticated: false, localId: null, privacyAccepted: false });
  const app = renderRouter(routes, { initialUrl: '/privacy' });
  expect(await screen.findByText('隐私正文')).toBeTruthy();
  expect(app.getPathname()).toBe('/privacy');
});

it('keeps workspace deep links behind consent even with a previous session', async () => {
  useAuthStore.setState({ isAuthenticated: true, localId: null, privacyAccepted: false });
  const app = renderRouter(routes, { initialUrl: '/tasks' });
  expect(await screen.findByText('登录入口')).toBeTruthy();
  expect(app.getPathname()).toBe('/login');
});
