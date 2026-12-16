import {
  getAccessToken,
  setAccessToken,
  clearTokens,
  getSavedCredentials,
  setSavedCredentials,
} from '@/shared/lib/storage';
import { serverKey } from '@/shared/config/server';
import * as SecureStore from 'expo-secure-store';

// expo-secure-store 已在 jest.setup.ts 中 mock
const mockedGetItemAsync = jest.mocked(SecureStore.getItemAsync);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Token 管理', () => {
  it('不读取没有明确归属的旧凭据', async () => {
    mockedGetItemAsync.mockResolvedValueOnce('test-token');
    const token = await getAccessToken();
    expect(token).toBeNull();
    expect(SecureStore.getItemAsync).toHaveBeenCalledWith('user_access_token');
  });

  it('令牌对与服务器绑定且原子写入', async () => {
    await setAccessToken('access-123', 'refresh-123');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('user_access_token',
      JSON.stringify({ server: serverKey(), value: { accessToken: 'access-123', refreshToken: 'refresh-123' } }));
    expect(SecureStore.setItemAsync).toHaveBeenCalledTimes(1);
  });

  it('clearTokens 应删除所有 token', async () => {
    await clearTokens();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('user_access_token');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('user_refresh_token');
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('ticktock_auth');
  });
});

describe('记住密码', () => {
  it('remember=true 时应保存凭据', async () => {
    await setSavedCredentials('test@test.com', '123456', true);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      'ticktock_remember_credentials',
      JSON.stringify({ server: serverKey(), value: { email: 'test@test.com', password: '123456' } }),
    );
  });

  it('remember=false 时应删除凭据', async () => {
    await setSavedCredentials('test@test.com', '123456', false);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('ticktock_remember_credentials');
  });

  it('getSavedCredentials 有缓存时应返回凭据对象', async () => {
    mockedGetItemAsync.mockResolvedValueOnce(
      JSON.stringify({ server: serverKey(), value: { email: 'test@test.com', password: '123456' } }),
    );
    const result = await getSavedCredentials();
    expect(result).toEqual({ email: 'test@test.com', password: '123456' });
  });

  it('getSavedCredentials 无缓存时应返回 null', async () => {
    mockedGetItemAsync.mockResolvedValueOnce(null);
    const result = await getSavedCredentials();
    expect(result).toBeNull();
  });
});
