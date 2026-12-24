import * as updates from 'expo-updates';
import { appVersion, checkHotUpdate, checkRelease } from './mobileUpdates';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('@/shared/i18n', () => ({ t: (source: string) => source }));
jest.mock('expo-constants', () => ({
  expoConfig: { extra: { mobileUpdatesUrl: 'https://updates.example/api/mobile-updates', androidRelease: { version: '1.1.1', runtimeVersion: '1.1.0(14)' } } },
}));
jest.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: (name: string) => name === 'ExpoApplication'
    ? { applicationId: 'org.ticktock.app', nativeApplicationVersion: '1.1.0', nativeBuildVersion: '14' }
    : {},
}));
jest.mock('expo-updates', () => ({
  isEnabled: true,
  runtimeVersion: '1.1.0(14)',
  updateId: '3032b403-24ab-4a48-91e0-7a8f08c3da83',
  checkForUpdateAsync: jest.fn(),
  UpdateCheckResultNotAvailableReason: { UPDATE_PREVIOUSLY_FAILED: 'updatePreviouslyFailed' },
}));

const release = { version: '1.1.0', build: 14, id: '0cf790b3-e018-428a-8669-360cd02f858e', notes: '任务分组' };
const request = jest.fn();
const manifestCheck = updates.checkForUpdateAsync as jest.Mock;
const originalFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = request;
});
afterAll(() => {
  globalThis.fetch = originalFetch;
});
beforeEach(() => {
  request.mockReset();
  manifestCheck.mockReset();
});

function respond(value: unknown) {
  request.mockResolvedValueOnce({ status: 200, ok: true, json: async () => value });
}

test('only overlapping checks share metadata and a failed request can be retried immediately', async () => {
  request.mockRejectedValueOnce(new Error('offline'));
  await expect(Promise.all([checkRelease(), checkRelease()])).rejects.toThrow('offline');
  expect(request).toHaveBeenCalledTimes(1);
  const apk = { ...release, version: '1.2.0', build: 15 };
  respond(apk);
  await expect(checkRelease()).resolves.toEqual({ kind: 'apk', release: apk });
  expect(request).toHaveBeenCalledTimes(2);
  expect(manifestCheck).not.toHaveBeenCalled();
});

test.each([null, {}, { ...release, build: -1 }, { ...release, build: 1.5 }, { ...release, build: 2 ** 31 },
  { ...release, id: 'bad-id' }, { ...release, version: ' ' }])(
  'rejects invalid release metadata %p',
  async (fields) => {
    respond(fields);
    await expect(checkRelease()).rejects.toThrow();
    expect(manifestCheck).not.toHaveBeenCalled();
  },
);

test('empty channels, older builds, incompatible runtimes and the running update are not offered', async () => {
  request.mockResolvedValueOnce({ status: 204 });
  respond({ ...release, build: 13 });
  await expect(checkRelease()).resolves.toMatchObject({ kind: 'message' });
  await expect(checkRelease()).resolves.toMatchObject({ kind: 'message' });
  await expect(checkHotUpdate({ ...release, version: '1.0.9' }, updates)).resolves.toMatchObject({ kind: 'message' });
  await expect(checkHotUpdate({ ...release, id: updates.updateId! }, updates)).resolves.toMatchObject({ kind: 'message' });
  expect(manifestCheck).not.toHaveBeenCalled();
});

test('a previously failed or superseded OTA is not presented', async () => {
  manifestCheck.mockResolvedValueOnce({ isAvailable: false, reason: 'updatePreviouslyFailed' });
  await expect(checkHotUpdate(release, updates)).resolves.toMatchObject({ kind: 'message', message: '此更新曾启动失败，已保留可用版本' });
  manifestCheck.mockResolvedValueOnce({ isAvailable: true, manifest: { id: '31703ecc-f518-4257-ab91-9e758d18774d' } });
  await expect(checkHotUpdate(release, updates)).resolves.toMatchObject({ kind: 'message', message: '更新已变更，请重新检查' });
});

test.each([
  [{ version: '1.1.2', runtimeVersion: '1.1.0(14)' }, '1.1.2'],
  [{ version: '1.3.0', runtimeVersion: '1.3.0(18)' }, '1.1.1'],
  [undefined, '1.1.1'],
] as const)('uses the display version only from a matching OTA manifest %p', async (androidRelease, version) => {
  expect(appVersion).toBe('1.1.1');
  const manifest = { id: release.id.toUpperCase(), extra: { expoClient: { extra: { androidRelease } } } };
  manifestCheck.mockResolvedValueOnce({ isAvailable: true, manifest });
  await expect(checkHotUpdate(release, updates)).resolves.toEqual({ kind: 'ota', release: { ...release, version } });
  expect(manifestCheck).toHaveBeenCalledTimes(1);
});
