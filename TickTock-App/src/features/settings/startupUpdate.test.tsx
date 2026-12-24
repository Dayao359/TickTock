import { act, fireEventAsync, render } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import StartupUpdate from './components/StartupUpdate';
import { apkTransfer, checkRelease, downloadRelease, type UpdateStatus } from './mobileUpdates';
import { postponeUpdate, releaseNotes, startupOffer } from './startupUpdate';
import { useApkTransfer, useUpdateTransfer } from './updateTransfer';
import { getUpdateReminder, saveUpdateReminder } from '@/shared/lib/storage';

let mockPath = '/tasks';
jest.mock('expo-router', () => ({ usePathname: () => mockPath }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: jest.requireActual('react-native').View },
  ZoomIn: { duration: () => ({ withInitialValues: () => undefined }) },
}));
jest.mock('@/shared/components/ui/MotionWindow', () => ({ MotionModal: jest.requireActual('react-native').View }));
jest.mock('@/shared/components/ui/AppDialog', () => ({ hasAppDialog: () => false }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/shared/lib/workspaceResume', () => ({ saveWorkspace: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/shared/lib/storage', () => ({ getUpdateReminder: jest.fn(), saveUpdateReminder: jest.fn() }));
jest.mock('@/state/ui/useUIStore', () => ({
  startPages: { tasks: '任务', focus: '专注' },
  useUIStore: Object.assign(() => false, { getState: () => ({ isSettingsOpen: false }) }),
}));
jest.mock('./mobileUpdates', () => ({
  appVersion: '1.1.0', checkRelease: jest.fn(), downloadRelease: jest.fn(),
  apkTransfer: { apkStatus: jest.fn(), installApk: jest.fn(), startApk: jest.fn() },
}));

const release = { version: '1.1.1', build: 15, id: 'new-apk', notes: '## 更新内容\n- **新增**任务提醒\n2. 优化日历' };
const apk = { kind: 'apk' as const, release };
const ota = { kind: 'ota' as const, release: { ...release, version: '1.1.0', build: 14, id: 'new-ota' } };
const native = jest.mocked(apkTransfer!);
const check = jest.mocked(checkRelease);
let stored: string | null;
let onState: (state: AppStateStatus) => void;
const originalState = AppState.currentState;

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, cb) => {
    onState = cb as typeof onState;
    return { remove: jest.fn() };
  });
  stored = null;
  mockPath = '/tasks';
  jest.mocked(getUpdateReminder).mockImplementation(async () => stored);
  jest.mocked(saveUpdateReminder).mockImplementation(async value => { stored = value; });
  useUpdateTransfer.setState(useUpdateTransfer.getInitialState());
  useApkTransfer.setState(useApkTransfer.getInitialState());
  check.mockResolvedValue(apk);
  native.apkStatus.mockResolvedValue({ phase: 'idle' });
  native.installApk.mockResolvedValue(true);
});
afterEach(() => {
  AppState.currentState = originalState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function settle() {
  await act(async () => { jest.advanceTimersByTime(1000); });
}

test('waits for the home screen and checks only once across tabs, workspace changes and resumes', async () => {
  mockPath = '/';
  const screen = render(<StartupUpdate enabled={false} />);
  await settle();
  screen.rerender(<StartupUpdate enabled />);
  await settle();
  expect(check).not.toHaveBeenCalled();
  mockPath = '/focus';
  screen.rerender(<StartupUpdate enabled />);
  expect(check).not.toHaveBeenCalled();
  await settle();
  expect(screen.getByText('发现新版本')).toBeTruthy();
  expect(screen.getByText('新增任务提醒')).toBeTruthy();
  await fireEventAsync.press(screen.getByText('稍后提醒'));
  onState('background');
  onState('active');
  screen.rerender(<StartupUpdate enabled={false} />);
  mockPath = '/tasks';
  screen.rerender(<StartupUpdate enabled />);
  await settle();
  expect(screen.queryByText('发现新版本')).toBeNull();
  expect(check).toHaveBeenCalledTimes(1);
  expect(saveUpdateReminder).toHaveBeenCalledTimes(1);
});

test('a backdrop tap is a 24 hour postponement, never a permanent skip or a manual check filter', async () => {
  const screen = render(<StartupUpdate enabled />);
  await settle();
  await fireEventAsync.press(screen.getByTestId('update-backdrop'));
  expect(screen.queryByText('发现新版本')).toBeNull();
  expect(await checkRelease()).toEqual(apk);
  jest.advanceTimersByTime(86400000 - 1);
  expect(await startupOffer()).toBeNull();
  jest.advanceTimersByTime(1);
  expect(await startupOffer()).toMatchObject(apk);
});

test('a new OTA on the same runtime can prompt immediately and old or malformed preferences do not block it', async () => {
  await postponeUpdate(ota);
  check.mockResolvedValueOnce(ota).mockResolvedValueOnce({ ...ota, release: { ...ota.release, id: 'other' } });
  expect(await startupOffer()).toBeNull();
  expect(await startupOffer()).toMatchObject({ release: { id: 'other' } });
  stored = '{';
  expect(await startupOffer()).toMatchObject(apk);
});

test('no update, network failures and in-flight transfers never show an offer', async () => {
  check.mockResolvedValueOnce({ kind: 'message', message: '已是最新版本' }).mockRejectedValueOnce(Error('offline'));
  expect(await startupOffer()).toBeNull();
  expect(await startupOffer()).toBeNull();
  native.apkStatus.mockResolvedValueOnce({ phase: 'download', build: 15 });
  expect(await startupOffer()).toBeNull();
  expect(check).toHaveBeenCalledTimes(2);
});

test('an outdated startup response cannot interrupt a later foreground session', async () => {
  let finish!: (status: UpdateStatus) => void;
  check.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const screen = render(<StartupUpdate enabled />);
  await settle();
  onState('background');
  onState('active');
  await act(async () => { finish(apk); });
  expect(screen.queryByText('发现新版本')).toBeNull();
});

test('a matching ready APK requires confirmation and does not start a second download', async () => {
  native.apkStatus.mockResolvedValue({ phase: 'ready', build: 15 });
  const screen = render(<StartupUpdate enabled />);
  await settle();
  expect(screen.getByText('更新已就绪')).toBeTruthy();
  expect(native.installApk).not.toHaveBeenCalled();
  await fireEventAsync.press(screen.getByText('安装更新'));
  expect(native.installApk).toHaveBeenCalledTimes(1);
  expect(native.startApk).not.toHaveBeenCalled();
});

test('a newer release does not reuse an old downloaded file and an enqueue failure can be retried', async () => {
  native.apkStatus.mockResolvedValueOnce({ phase: 'ready', build: 14 });
  native.startApk.mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce(undefined);
  const screen = render(<StartupUpdate enabled />);
  await settle();
  await fireEventAsync.press(screen.getByText('立即更新'));
  expect(screen.getByText('安装包下载失败，请重试')).toBeTruthy();
  native.apkStatus.mockResolvedValueOnce({ phase: 'download', build: 15 });
  await fireEventAsync.press(screen.getByText('重试'));
  expect(native.startApk).toHaveBeenLastCalledWith(15);
  expect(native.installApk).not.toHaveBeenCalled();
  expect(useApkTransfer.getState().status.phase).toBe('download');
  expect(screen.queryByText('发现新版本')).toBeNull();
});

test('same-version OTA uses its own action and never launches the APK installer', async () => {
  check.mockResolvedValueOnce(ota);
  jest.mocked(downloadRelease).mockResolvedValueOnce(null);
  const screen = render(<StartupUpdate enabled />);
  await settle();
  expect(screen.getByText('热更新')).toBeTruthy();
  await fireEventAsync.press(screen.getByText('立即更新'));
  expect(downloadRelease).toHaveBeenCalledTimes(1);
  expect(native.startApk).not.toHaveBeenCalled();
});

test('release notes are plain text, including numbered lists and markdown links', () => {
  expect(releaseNotes(release.notes + '\n* [详情](https://example.com)')).toEqual(['新增任务提醒', '优化日历', '详情']);
  expect(releaseNotes('')).toEqual([]);
});
