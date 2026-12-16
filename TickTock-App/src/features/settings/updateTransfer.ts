import { t as tr } from '@/shared/i18n';
import { saveWorkspace } from '@/shared/lib/workspaceResume';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { apkTransfer, type ApkStatus, downloadRelease, previewApkNotice, previewUsesProductionApks, restartWithUpdate } from './mobileUpdates';

type Phase = 'idle' | 'download' | 'ready' | 'restart' | 'failed';
type Display = 'foreground' | 'background' | 'viewing';
export const useUpdateTransfer = create<{ phase: Phase; error: string; display: Display }>(() => ({
  phase: 'idle',
  error: '',
  display: 'foreground',
}));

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
  if (!['idle', 'failed'].includes(useUpdateTransfer.getState().phase)) return;
  useUpdateTransfer.setState({ phase: 'download', error: '', display: 'foreground' });
  try {
    if (await downloadRelease() === null) {
      useUpdateTransfer.setState({ phase: 'idle', error: '' });
      return;
    }
    useUpdateTransfer.setState({ phase: 'ready' });
    await resumeUpdate();
  } catch {
    useUpdateTransfer.setState({ phase: 'failed', error: tr("下载未完成，请检查网络后重试。") });
  }
}

type ApkState = { status: ApkStatus; error: string };
export const useApkTransfer = create<ApkState>(() => ({ status: { phase: 'idle' }, error: '' }));
let installPending = false;
let installing = false;
let refreshing = false;
let starting = false;
let cancellingApk = false;
let apkGeneration = 0;

export async function installDownloadedApk() {
  if (!apkTransfer || installing || cancellingApk || AppState.currentState !== 'active') return;
  installing = true;
  installPending = false;
  try {
    await saveWorkspace().catch(() => undefined);
    const opened = await apkTransfer.installApk();
    useApkTransfer.setState({ error: opened ? '' : tr("允许安装后，请返回设置并点「安装更新」。") });
  } catch { useApkTransfer.setState({ error: tr("安装包校验或安装失败，请重新检查更新。") }); }
  finally { installing = false; }
}

export async function refreshApk() {
  if (!apkTransfer?.apkStatus || refreshing || starting || cancellingApk || AppState.currentState !== 'active') return;
  refreshing = true;
  const generation = apkGeneration;
  try {
    const status = await apkTransfer.apkStatus();
    if (generation !== apkGeneration) return;
    if (status.phase === 'ready' && previewUsesProductionApks) {
      installPending = false;
      useApkTransfer.setState({ status: { phase: 'idle' }, error: '' });
      return;
    }
    // A system download can outlive the JS process. Recover it without interrupting
    // the new workspace session with a modal or package installer.
    if (useApkTransfer.getState().status.phase === 'idle' && (status.phase === 'download' || status.phase === 'ready')) {
      backgroundDownload();
    }
    if (status.phase === 'download') installPending = true;
    useApkTransfer.setState({ status });
    if (status.phase === 'ready' && useUpdateTransfer.getState().display === 'foreground' && (installPending || status.pendingInstall))
      await installDownloadedApk();
  } catch {
    if (generation === apkGeneration) useApkTransfer.setState({ status: { phase: 'failed' }, error: tr("无法读取下载进度，请重新检查更新。") });
  }
  finally { refreshing = false; }
}

export async function startApk(build: number) {
  if (previewUsesProductionApks) throw Error(previewApkNotice());
  if (!apkTransfer?.startApk) throw Error(tr("当前版本不支持应用内安装"));
  if (starting || cancellingApk || installing) return;
  apkGeneration++;
  starting = true;
  try {
    await apkTransfer.startApk(build);
    installPending = true;
    useUpdateTransfer.setState({ display: 'foreground' });
    useApkTransfer.setState({ status: { phase: 'download' }, error: '' });
  } finally { starting = false; }
  await refreshApk();
}

export async function cancelDownload(isApk: boolean) {
  if (!isApk) {
    if (useUpdateTransfer.getState().phase === 'download') await apkTransfer?.cancelDownload?.();
    return;
  }
  if (!apkTransfer?.cancelApk || cancellingApk || installing || useApkTransfer.getState().status.phase !== 'download') return;
  cancellingApk = true;
  apkGeneration++;
  try {
    if (await apkTransfer.cancelApk()) {
      installPending = false;
      useApkTransfer.setState({ status: { phase: 'idle' }, error: '' });
    }
  } finally {
    cancellingApk = false;
  }
  await refreshApk();
}
