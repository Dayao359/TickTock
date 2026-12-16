import * as mobileUpdates from './mobileUpdates';
import { apkTransfer, downloadRelease, restartWithUpdate, type ApkStatus } from './mobileUpdates';
import { backgroundDownload, cancelDownload, installDownloadedApk, refreshApk, resumeUpdate, startApk, startUpdate, useApkTransfer, useUpdateTransfer, viewDownload } from './updateTransfer';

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
