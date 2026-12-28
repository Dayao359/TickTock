import { fetch } from 'expo/fetch';
import { Platform } from 'react-native';
import { nativeLogin } from './nativeUac';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import LoginScreen from './screens/LoginScreen';
import { getLoginProvider } from './uac';
import { authApi } from './api/authApi';
import { enterProfile, selection, setMode } from '@/features/local/database';
import { consentPrompt, useAuthStore } from '@/state/auth/useAuthStore';
import { showDialog } from '@/shared/components/ui/AppDialog';

const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ Link: 'Link', useRouter: () => ({ navigate: mockNavigate }), useNavigation: () => ({ isFocused: () => true }) }));
jest.mock('./nativeUac', () => ({ nativeLogin: jest.fn(), prepareNativeLogin: jest.fn() }));
jest.mock('./uac', () => ({ getLoginProvider: jest.fn(), loginError: String }));
jest.mock('./api/authApi', () => ({ authApi: { login: jest.fn(), logout: jest.fn(), getMe: jest.fn() } }));
jest.mock('@/shared/api/client', () => ({ apiClient: {} }));
jest.mock('@/features/local/database', () => ({ selection: jest.fn(), enterProfile: jest.fn(), setMode: jest.fn(),
  localProfileChoices: jest.fn().mockResolvedValue({ profiles: [], selectedId: '', autoLocal: false }) }));
jest.mock('@/features/local/backup', () => ({}));
jest.mock('@/shared/components/ui/AppDialog', () => ({ showDialog: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const initial = useAuthStore.getInitialState();
const profile = { id: 'local-id', name: '本地用户', avatar: '' };
const account = { id: 'account-id', name: '同步用户', email: 'user@example.test' };

beforeEach(() => {
  jest.clearAllMocks();
  const disk = new Map<string, string>();
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async (key) => disk.get(key) ?? null);
  jest.mocked(SecureStore.setItemAsync).mockImplementation(async (key, value) => { disk.set(key, value); });
  jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async (key) => { disk.delete(key); });
  useAuthStore.setState(initial, true);
  jest.mocked(selection).mockResolvedValue(null);
});

it('blocks both modes before consent, then opens the local user picker without logging in', async () => {
  await useAuthStore.getState().verifySession();
  const view = render(<LoginScreen />);
  const checkbox = view.getByRole('checkbox', { name: '同意隐私政策' });
  expect(checkbox).not.toBeChecked();
  fireEvent.press(view.getByRole('button', { name: '登录' }));
  fireEvent(view.getByPlaceholderText('请输入密码'), 'submitEditing');
  fireEvent.press(view.getByText('进入本地模式'));
  expect(showDialog).toHaveBeenCalledWith('隐私政策', consentPrompt);
  expect(showDialog).toHaveBeenCalledTimes(3);
  expect(getLoginProvider).not.toHaveBeenCalled();
  expect(enterProfile).not.toHaveBeenCalled();

  fireEvent.press(checkbox);
  await waitFor(() => expect(checkbox).toBeChecked());
  fireEvent.press(view.getByText('进入本地模式'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/(auth)/local-users'));
  expect(enterProfile).not.toHaveBeenCalled();
  expect(getLoginProvider).not.toHaveBeenCalled();
});

it('keeps consent after account logout and a cold start, until explicitly unchecked', async () => {
  await useAuthStore.getState().setPrivacyAccepted(true);
  jest.mocked(selection).mockResolvedValue({ ...profile, mode: 'login', autoLocal: 0 });
  jest.mocked(authApi.login).mockResolvedValue({ success: true, data: { user: account, accessToken: 'token' } });
  jest.mocked(authApi.logout).mockResolvedValue({ success: true, data: { message: 'ok' } });
  expect(await useAuthStore.getState().login(account.email, 'password')).toEqual({ ok: true });
  expect(setMode).toHaveBeenCalledWith('cloud');
  await useAuthStore.getState().logout();
  useAuthStore.setState(initial, true);
  await useAuthStore.getState().verifySession();
  const view = render(<LoginScreen />);
  const checkbox = view.getByRole('checkbox', { name: '同意隐私政策' });
  expect(checkbox).toBeChecked();
  fireEvent.press(checkbox);
  await waitFor(() => expect(checkbox).not.toBeChecked());
  await act(() => useAuthStore.getState().verifySession());
  expect(useAuthStore.getState().privacyAccepted).toBe(false);
});

it('requires an explicit choice on upgrade with an existing token or local profile', async () => {
  await SecureStore.setItemAsync('user_access_token', 'existing');
  jest.mocked(selection).mockResolvedValue({ ...profile, mode: 'local', autoLocal: 1 });
  await useAuthStore.getState().verifySession();
  expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: false, localId: null, privacyAccepted: false });
  expect(enterProfile).not.toHaveBeenCalled();
  expect(authApi.getMe).not.toHaveBeenCalled();
});

it.each(['local', 'uac'] as const)('defaults Android auto-login independently of remember for %s', async mode => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  try {
    await useAuthStore.getState().setPrivacyAccepted(true);
    jest.mocked(getLoginProvider).mockResolvedValue({ mode });
    jest.mocked(nativeLogin).mockResolvedValue(null);
    jest.mocked(authApi.login).mockResolvedValue({ success: true, data: { user: account, accessToken: 'test' } });
    const view = render(<LoginScreen />);
    const automatic = view.getByRole('checkbox', { name: '自动登录' });
    await waitFor(() => expect(automatic).toBeChecked());
    expect(view.getByRole('checkbox', { name: '记住我' })).not.toBeChecked();
    fireEvent.changeText(view.getByPlaceholderText('请输入邮箱或用户名'), account.email);
    fireEvent.changeText(view.getByPlaceholderText('请输入密码'), 'test');
    fireEvent.press(view.getByRole('button', { name: '登录' }));
    await waitFor(() => expect(mode === 'uac' ? nativeLogin : authApi.login).toHaveBeenCalled());
    expect(await SecureStore.getItemAsync('ticktock_auto_login')).toBe('true');
    expect(await useAuthStore.getState().getSavedCredentials()).toBeNull();
    view.unmount();
    await SecureStore.setItemAsync('ticktock_auto_login', 'false');
    const reopened = render(<LoginScreen />);
    const previous = reopened.getByRole('checkbox', { name: '自动登录' });
    await waitFor(() => expect(previous).toBeEnabled());
    expect(previous).not.toBeChecked();
  } finally {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: original });
  }
});

it('shows the confirmed server and discards the previous sign-in form after switching', async () => {
  await useAuthStore.getState().verifySession();
  await useAuthStore.getState().setPrivacyAccepted(true);
  jest.mocked(fetch).mockResolvedValueOnce({
    ok: true, headers: { get: () => 'application/json' },
    json: async () => ({ success: true, data: { status: 'ok' } }),
  } as never);
  const view = render(<LoginScreen />);
  fireEvent.changeText(view.getByPlaceholderText('请输入密码'), 'old-password');
  fireEvent.press(view.getByText('同步服务器'));
  fireEvent.changeText(view.getByLabelText('服务器地址'), 'https://self.example.test');
  fireEvent.press(view.getByText('验证并切换'));
  expect(await view.findByText('https://self.example.test/api/v1')).toBeTruthy();
  expect(view.getByPlaceholderText('请输入密码').props.value).toBe('');
  expect(authApi.login).not.toHaveBeenCalled();
});
