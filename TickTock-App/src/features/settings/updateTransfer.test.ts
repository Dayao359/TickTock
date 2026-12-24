import * as mobileUpdates from './mobileUpdates';
import { apkTransfer, downloadRelease, restartWithUpdate, type ApkStatus } from './mobileUpdates';
import { backgroundDownload, cancelDownload, installDownloadedApk, isUpdateBusy, refreshApk, resumeUpdate, startApk, startUpdate, useApkTransfer, useUpdateTransfer, viewDownload } from './updateTransfer';

jest.mock('./mobileUpdates', () => ({
  __esModule: true,
  apkTransfer: { cancelApk: jest.fn(), cancelDownload: jest.fn(), startApk: jest.fn(), apkStatus: jest.fn(), installApk: jest.fn() },
  downloadRelease: jest.fn(),
  previewUsesProductionApks: false,
  previewApkNotice: () => 'Use a preview APK',
  restartWithUpdate: jest.fn(),
}));
jest.mock('react-native', () => ({ AppState: { currentState: 'active' } }));
jest.mock('@/shared/i18n', () => ({ t: (message: string) => message }));
jest.mock('@/shared/lib/workspaceResume', () => ({ saveWorkspace: jest.fn().mockResolvedValue(undefined) }));

const native = jest.mocked(apkTransfer!);
it('does not offer a previously downloaded production installer in the preview app', async () => {
  const preview = jest.replaceProperty(mobileUpdates, 'previewUsesProductionApks', true);
  try {
    native.apkStatus.mockResolvedValueOnce({ phase: 'ready', pendingInstall: true });
    await refreshApk();
    expect(useApkTransfer.getState().status.phase).toBe('idle');
    expect(native.installApk).not.toHaveBeenCalled();
    await expect(startApk(10)).rejects.toThrow('Use a preview APK');
    expect(native.startApk).not.toHaveBeenCalled();
  } finally { preview.restore(); }
});
beforeEach(() => {
  jest.clearAllMocks();
  useUpdateTransfer.setState(useUpdateTransfer.getInitialState());
  useApkTransfer.setState(useApkTransfer.getInitialState());
});

it('cancels an OTA without restarting and allows a fresh download', async () => {
  let finish!: (result: string | null) => void;
  jest.mocked(downloadRelease).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  native.cancelDownload!.mockImplementationOnce(async () => { finish(null); return true; });
  const first = startUpdate();
  await cancelDownload(false);
  await first;
  expect(useUpdateTransfer.getState().phase).toBe('idle');
  expect(restartWithUpdate).not.toHaveBeenCalled();
  jest.mocked(downloadRelease).mockResolvedValueOnce('new-id');
  await startUpdate();
  expect(restartWithUpdate).toHaveBeenCalledTimes(1);
});

it('ignores an older APK status result after cancellation and can restart the download', async () => {
  native.apkStatus.mockResolvedValue({ phase: 'download' });
  await startApk(8);
  let finishStatus!: (status: ApkStatus) => void;
  native.apkStatus.mockReturnValueOnce(new Promise(resolve => { finishStatus = resolve; }));
  const poll = refreshApk();
  native.cancelApk!.mockResolvedValueOnce(true);
  await cancelDownload(true);
  finishStatus({ phase: 'ready', pendingInstall: true });
  await poll;
  expect(useApkTransfer.getState().status.phase).toBe('idle');
  expect(native.installApk).not.toHaveBeenCalled();
  await startApk(8);
  expect(useApkTransfer.getState().status.phase).toBe('download');
  expect(native.startApk).toHaveBeenCalledTimes(2);
});

it('keeps a background OTA running when reopened and waits for an explicit restart', async () => {
  let finish!: (result: string) => void;
  jest.mocked(downloadRelease).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const pending = startUpdate();
  backgroundDownload();
  expect(useUpdateTransfer.getState()).toMatchObject({ phase: 'download', display: 'background' });
  viewDownload();
  expect(useUpdateTransfer.getState()).toMatchObject({ phase: 'download', display: 'viewing' });
  finish('new-id');
  await pending;
  await resumeUpdate();
  expect(downloadRelease).toHaveBeenCalledTimes(1);
  expect(restartWithUpdate).not.toHaveBeenCalled();
  expect(useUpdateTransfer.getState().phase).toBe('ready');
  await resumeUpdate(true);
  expect(restartWithUpdate).toHaveBeenCalledTimes(1);
});

it('keeps polling a background APK and waits for an explicit install after completion', async () => {
  native.apkStatus.mockResolvedValueOnce({ phase: 'download', bytes: 1, total: 4 });
  await startApk(8);
  backgroundDownload();
  native.apkStatus.mockResolvedValueOnce({ phase: 'download', bytes: 3, total: 4 });
  await refreshApk();
  expect(useApkTransfer.getState().status.bytes).toBe(3);
  viewDownload();
  native.apkStatus.mockResolvedValueOnce({ phase: 'ready', pendingInstall: true });
  await refreshApk();
  expect(native.installApk).not.toHaveBeenCalled();
  expect(useApkTransfer.getState().status.phase).toBe('ready');
  await installDownloadedApk();
  expect(native.startApk).toHaveBeenCalledTimes(1);
  expect(native.installApk).toHaveBeenCalledTimes(1);
});

it('recovers a system download after a cold start without opening the installer', async () => {
  native.apkStatus.mockResolvedValueOnce({ phase: 'ready', pendingInstall: true });
  await refreshApk();
  expect(useUpdateTransfer.getState().display).toBe('background');
  expect(useApkTransfer.getState().status.phase).toBe('ready');
  expect(native.installApk).not.toHaveBeenCalled();
});

it('shares one download lookup between launch and settings before deciding to start a transfer', async () => {
  let finish!: (value: ApkStatus) => void;
  native.apkStatus.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const first = refreshApk();
  const next = refreshApk();
  const manual = startUpdate();
  const launch = startApk(16);
  expect(next).toBe(first);
  finish({ phase: 'download', build: 16, bytes: 5 });
  await Promise.all([first, next, manual, launch]);
  expect(isUpdateBusy()).toBe(true);
  expect(native.apkStatus).toHaveBeenCalledTimes(1);
  expect(native.startApk).not.toHaveBeenCalled();
  expect(downloadRelease).not.toHaveBeenCalled();
  expect(useUpdateTransfer.getState().display).toBe('background');
});

it('prevents double taps or concurrent OTA starts while the native APK job is starting or running', async () => {
  let finish!: () => void;
  native.startApk.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  native.apkStatus.mockResolvedValueOnce({ phase: 'download' });
  const launch = startApk(16);
  expect(isUpdateBusy()).toBe(true);
  await Promise.all([startApk(16), startUpdate()]);
  finish();
  await launch;
  await Promise.all([startApk(16), startUpdate()]);
  expect(native.startApk).toHaveBeenCalledTimes(1);
  expect(downloadRelease).not.toHaveBeenCalled();
  expect(useApkTransfer.getState().status).toMatchObject({ phase: 'download', build: 16 });
});

it('blocks APK starts until a foreground OTA has finished and leaves failed downloads retryable', async () => {
  let reject!: () => void;
  jest.mocked(downloadRelease).mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
  const launch = startUpdate();
  await Promise.all([startApk(16), startUpdate()]);
  expect(native.startApk).not.toHaveBeenCalled();
  expect(downloadRelease).toHaveBeenCalledTimes(1);
  reject();
  await launch;
  expect(useUpdateTransfer.getState()).toMatchObject({ phase: 'failed', retryDownload: true });
  expect(isUpdateBusy()).toBe(false);
});

it('preserves the requested build across failures, and does not repeat an installation on foreground changes', async () => {
  native.apkStatus.mockResolvedValueOnce({ phase: 'failed' });
  await startApk(16);
  expect(useApkTransfer.getState()).toMatchObject({ status: { phase: 'failed', build: 16 }, retry: 'download' });
  native.apkStatus.mockResolvedValue({ phase: 'ready', build: 16, pendingInstall: true });
  native.installApk.mockResolvedValueOnce(true);
  await startApk(16);
  await refreshApk();
  expect(native.installApk).toHaveBeenCalledTimes(1);
  expect(useApkTransfer.getState()).toMatchObject({ status: { phase: 'ready' }, retry: null, error: '' });
  expect(isUpdateBusy()).toBe(false);
});

it('allows installation after permission was granted and skips the second download', async () => {
  native.apkStatus.mockResolvedValue({ phase: 'ready', build: 16, pendingInstall: true });
  native.installApk.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await refreshApk();
  expect(isUpdateBusy()).toBe(false);
  await Promise.all([startApk(16), startApk(16), installDownloadedApk()]);
  expect(native.installApk).toHaveBeenCalledTimes(1);
  expect(useApkTransfer.getState().retry).toBe('install');
  await refreshApk();
  expect(native.installApk).toHaveBeenCalledTimes(1);
  await installDownloadedApk();
  expect(useApkTransfer.getState().retry).toBeNull();
  expect(native.installApk).toHaveBeenCalledTimes(2);
  expect(native.startApk).not.toHaveBeenCalled();
});

it.each(['failed', 'idle', 'ready'] as const)('offers the correct action when the installer fails and APK state is %s', async phase => {
  native.apkStatus.mockResolvedValueOnce({ phase: 'ready', build: 16 }).mockResolvedValueOnce({ phase, build: 16 });
  native.installApk.mockRejectedValueOnce(new Error('verification'));
  await startApk(16);
  expect(useApkTransfer.getState()).toMatchObject({
    status: { build: 16, phase: phase === 'ready' ? 'ready' : 'failed' },
    retry: phase === 'ready' ? 'install' : 'download',
  });
  expect(isUpdateBusy()).toBe(false);
});

it('does not install when the native download completes while being cancelled', async () => {
  native.apkStatus.mockResolvedValueOnce({ phase: 'download' }).mockResolvedValueOnce({ phase: 'ready' });
  native.cancelApk!.mockResolvedValueOnce(false);
  await startApk(16);
  await cancelDownload(true);
  expect(native.installApk).not.toHaveBeenCalled();
  expect(useApkTransfer.getState().status).toMatchObject({ phase: 'ready', build: 16 });
});

it('recovers native failures silently until an explicit retry', async () => {
  native.apkStatus.mockResolvedValueOnce({ phase: 'failed', build: 16 });
  await refreshApk();
  expect(useApkTransfer.getState().retry).toBeNull();
  native.startApk.mockRejectedValueOnce(new Error('offline'));
  await expect(startApk(16)).rejects.toThrow('offline');
  expect(isUpdateBusy()).toBe(false);
});
