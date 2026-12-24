import { t as tr } from '@/shared/i18n';
import { saveWorkspace } from '@/shared/lib/workspaceResume';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { apkTransfer, type ApkStatus, downloadRelease, previewApkNotice, previewUsesProductionApks, restartWithUpdate } from './mobileUpdates';

type Phase = 'idle' | 'download' | 'ready' | 'restart' | 'failed';
type Display = 'foreground' | 'background' | 'viewing';
export const useUpdateTransfer = create<{ phase: Phase; error: string; display: Display; retryDownload: boolean }>(() => ({
  phase: 'idle',
  error: '',
  display: 'foreground',
  retryDownload: false,
}));

type ApkState = {
  status: ApkStatus;
  error: string;
  // Only failures from a user-initiated transfer should open a dialog.
  retry: 'download' | 'install' | null;
};
export const useApkTransfer = create<ApkState>(() => ({
  status: { phase: 'idle' },
  error: '',
  retry: null,
}));
let installing = false;
let starting = false;
let cancelling = false;
let refreshing: Promise<void> | undefined;
let apkGeneration = 0;

export function isUpdateBusy() {
  const phase = useUpdateTransfer.getState().phase;
  return starting || installing || cancelling || phase === 'download' || phase === 'restart' ||
    useApkTransfer.getState().status.phase === 'download';
}

export function backgroundDownload() {
  useUpdateTransfer.setState({ display: 'background' });
}

export function viewDownload() {
  useUpdateTransfer.setState({ display: 'viewing' });
}

export async function resumeUpdate(manual = false) {
  const { phase, display } = useUpdateTransfer.getState();
  if (phase !== 'ready' || AppState.currentState !== 'active' || (!manual && display !== 'foreground')) return;
  useUpdateTransfer.setState({ phase: 'restart', display: 'foreground' });
  try {
    await saveWorkspace().catch(() => undefined);
    await restartWithUpdate();
  } catch {
    useUpdateTransfer.setState({ phase: 'failed', error: tr("更新已下载，请重新打开 TickTock。") });
  }
}

export async function startUpdate() {
  if (isUpdateBusy()) return;
  if (refreshing) await refreshing;
  if (isUpdateBusy() || useUpdateTransfer.getState().phase === 'ready' || useApkTransfer.getState().status.phase === 'ready') return;
  useApkTransfer.setState({ retry: null, error: '' });
  useUpdateTransfer.setState({ phase: 'download', error: '', display: 'foreground', retryDownload: false });
  try {
    if (await downloadRelease() === null) {
      useUpdateTransfer.setState({ phase: 'idle', error: '' });
      return;
    }
    useUpdateTransfer.setState({ phase: 'ready' });
    await resumeUpdate();
  } catch {
    useUpdateTransfer.setState({ phase: 'failed', error: tr("下载未完成，请检查网络后重试。"), retryDownload: true });
  }
}

export async function installDownloadedApk() {
  if (isUpdateBusy()) return;
  if (refreshing) await refreshing;
  await offerInstaller();
}

async function offerInstaller() {
  const { status } = useApkTransfer.getState();
  if (!apkTransfer || previewUsesProductionApks || isUpdateBusy() || status.phase !== 'ready' || AppState.currentState !== 'active') return;
  installing = true;
  useUpdateTransfer.setState({ display: 'foreground' });
  useApkTransfer.setState({ error: '', retry: null });
  try {
    await saveWorkspace().catch(() => undefined);
    if (AppState.currentState !== 'active') return;
    const opened = await apkTransfer.installApk();
    if (!opened) useApkTransfer.setState({ retry: 'install', error: tr("允许安装后，请返回设置并点「安装更新」。") });
  } catch {
    // Recheck the file after native verification to select the right retry action.
    const latest = await apkTransfer.apkStatus().catch(() => status);
    const ready = latest.phase === 'ready';
    useApkTransfer.setState({
      status: ready ? latest : { phase: 'failed', build: status.build },
      retry: ready ? 'install' : 'download',
      error: tr("安装包校验或安装失败，请重新检查更新。"),
    });
  } finally { installing = false; }
}

async function readApk(generation: number) {
  if (!apkTransfer) return;
  const before = useApkTransfer.getState();
  const watching = before.status.phase === 'download';
  try {
    const status = await apkTransfer.apkStatus();
    if (generation !== apkGeneration) return;
    if (previewUsesProductionApks) {
      useApkTransfer.setState(useApkTransfer.getInitialState());
      return;
    }
    if (watching && (status.phase === 'failed' || status.phase === 'idle')) {
      useApkTransfer.setState({
        status: { phase: 'failed', build: status.build ?? before.status.build },
        retry: 'download',
        error: tr("安装包下载失败，请重试"),
      });
      return;
    }
    // A recovered system job must never open the package installer on its own.
    const sameBuild = !before.status.build || !status.build || status.build === before.status.build;
    if ((!watching || !sameBuild) && (status.phase === 'download' ||
        (status.phase === 'ready' && before.status.phase !== 'ready'))) backgroundDownload();
    if (sameBuild && before.retry && before.status.phase === status.phase) return;
    const build = status.build ?? (watching ? before.status.build : undefined);
    useApkTransfer.setState({ status: build ? { ...status, build } : status, retry: null, error: '' });
    if (watching && sameBuild && status.phase === 'ready' && useUpdateTransfer.getState().display === 'foreground') {
      await offerInstaller();
    }
  } catch {
    if (generation === apkGeneration) useApkTransfer.setState({
      status: { phase: 'failed', build: before.status.build },
      retry: watching ? 'download' : null,
      error: tr("无法读取下载进度，请重新检查更新。"),
    });
  }
}

export function refreshApk(): Promise<void> {
  if (refreshing) return refreshing;
  if (!apkTransfer?.apkStatus || starting || installing || cancelling || AppState.currentState !== 'active') return Promise.resolve();
  const generation = apkGeneration;
  refreshing = readApk(generation).finally(() => {
    if (generation === apkGeneration) refreshing = undefined;
  });
  return refreshing;
}

export async function startApk(build: number) {
  if (previewUsesProductionApks) throw Error(previewApkNotice());
  if (!apkTransfer?.startApk) throw Error(tr("当前版本不支持应用内安装"));
  if (isUpdateBusy()) return;
  if (refreshing) await refreshing;
  if (isUpdateBusy() || useUpdateTransfer.getState().phase === 'ready') return;
  const current = useApkTransfer.getState().status;
  if (current.phase === 'ready' && current.build === build) return offerInstaller();
  starting = true;
  try {
    await apkTransfer.startApk(build);
    useUpdateTransfer.setState({ phase: 'idle', error: '', display: 'foreground', retryDownload: false });
    useApkTransfer.setState({ status: { phase: 'download', build }, error: '', retry: null });
  } finally { starting = false; }
  await refreshApk();
}

export async function cancelDownload(isApk: boolean) {
  if (cancelling) return;
  if (!isApk) {
    if (useUpdateTransfer.getState().phase !== 'download') return;
    cancelling = true;
    // The final bytes may arrive before Android can cancel. Never restart on a cancelled tap.
    viewDownload();
    try {
      if (await apkTransfer?.cancelDownload?.() === false && useUpdateTransfer.getState().phase === 'download') {
        throw Error(tr("取消下载失败，请重试"));
      }
    } finally { cancelling = false; }
    return;
  }
  if (!apkTransfer?.cancelApk || installing || useApkTransfer.getState().status.phase !== 'download') return;
  cancelling = true;
  // Invalidate an outstanding poll without making cancellation wait for it.
  apkGeneration++;
  refreshing = undefined;
  try {
    if (await apkTransfer.cancelApk()) {
      useApkTransfer.setState(useApkTransfer.getInitialState());
      return;
    }
  } finally {
    cancelling = false;
  }
  // Completion may have won the race. Only install when explicitly requested again.
  viewDownload();
  await refreshApk();
  if (useApkTransfer.getState().status.phase === 'download') throw Error(tr("取消下载失败，请重试"));
}
