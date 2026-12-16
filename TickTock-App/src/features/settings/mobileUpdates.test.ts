import { apkTransfer, checkRelease, downloadRelease, mobileUpdatesEnabled } from './mobileUpdates';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-constants', () => ({ expoConfig: { extra: { mobileUpdatesUrl: '' } } }));
jest.mock('expo-modules-core', () => ({ requireOptionalNativeModule: () => ({}) }));
jest.mock('@/shared/i18n', () => ({ t: (message: string) => message }));

it('avoids the network and native download bridge when mobile updates are disabled', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected network request'));
  try {
    expect(mobileUpdatesEnabled).toBe(false);
    expect(apkTransfer).toBeNull();
    await expect(checkRelease()).resolves.toEqual({ kind: 'message', message: '当前安装包未配置更新地址' });
    await expect(downloadRelease()).rejects.toThrow('当前安装包未配置更新地址');
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    fetchMock.mockRestore();
  }
});
