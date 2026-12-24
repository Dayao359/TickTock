import { t as tr } from '@/shared/i18n';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type * as ExpoUpdates from 'expo-updates';

const application = requireOptionalNativeModule<{
  applicationId: string;
  nativeApplicationVersion: string;
  nativeBuildVersion: string;
}>('ExpoApplication');

const nativeVersion = application?.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '—';
const androidRelease = Constants.expoConfig?.extra?.androidRelease;
export const appVersion: string = Platform.OS === 'android' && typeof androidRelease?.version === 'string' &&
  androidRelease.runtimeVersion === `${nativeVersion}(${application?.nativeBuildVersion})`
  ? androidRelease.version : nativeVersion;
// The native update configuration is set during prebuild, independently of the sync API.
const base = Constants.expoConfig?.extra?.mobileUpdatesUrl as string | undefined;
export const mobileUpdatesEnabled = Boolean(base);

// A preview build may point at the stable OTA feed, but cannot install its APK.
export const previewUsesProductionApks = Platform.OS === 'android' &&
  application?.applicationId?.endsWith('.preview') === true &&
  process.env.EXPO_PUBLIC_PREVIEW_APKS !== 'true';

export const previewApkNotice = () => tr("当前是预览版，请使用预览版安装包更新。正式版可单独安装。");

export type Release = { version: string; build: number; id: string; notes: string };
export type UpdateStatus =
  | { kind: 'message'; message: string }
  | { kind: 'apk' | 'ota'; release: Release };

async function updatesModule(): Promise<typeof ExpoUpdates> {
  return import('expo-updates');
}

// Startup and Settings can ask for the same manifest concurrently. Only share a live
// request so a later manual check never uses cached availability or an earlier failure.
let checking: Promise<UpdateStatus> | undefined;
export function checkRelease(): Promise<UpdateStatus> {
  return checking ??= readRelease().finally(() => { checking = undefined; });
}

async function readRelease(): Promise<UpdateStatus> {
  const platform = Platform.OS;
  if (platform !== 'android' && platform !== 'ios')
    return { kind: 'message', message: tr("请在手机 App 中检查更新") };
  if (!base) return { kind: 'message', message: tr("当前安装包未配置更新地址") };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  let release: Release;
  try {
    const response = await fetch(base + '/' + platform, { signal: controller.signal });
    if (response.status === 204)
      return { kind: 'message', message: platform === 'ios' ? tr("尚未发布 iOS 更新") : tr("尚未发布 Android 版本") };
    if (!response.ok) throw new Error();
    const data: Partial<Release> | null = await response.json();
    if (
      typeof data?.build !== 'number' || !Number.isSafeInteger(data.build) || data.build < 1 ||
      (platform === 'android' && data.build > 0x7fffffff) ||
      typeof data.version !== 'string' || !data.version.trim() ||
      typeof data.id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.id)
    )
      throw new Error();
    release = {
      version: data.version.trim(), build: data.build, id: data.id.toLowerCase(),
      notes: typeof data.notes === 'string' ? data.notes : '',
    };
  } finally {
    clearTimeout(timeout);
  }

  const build = Number(
    application?.nativeBuildVersion ?? (platform === 'ios' ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode),
  );
  if (!Number.isSafeInteger(build) || build < 1) return { kind: 'message', message: tr("无法读取安装包版本") };
  if (release.build > build) {
    if (platform === 'ios') return { kind: 'message', message: tr("此更新需要新版 iPhone 安装包，请先安装对应的 IPA") };
    if (previewUsesProductionApks) return { kind: 'message', message: previewApkNotice() };
    return { kind: 'apk', release };
  }
  if (release.build < build) return { kind: 'message', message: tr("当前安装包高于已发布版本") };
  if (__DEV__ || !requireOptionalNativeModule('ExpoUpdates'))
    return { kind: 'message', message: tr("已连接发布源。请在正式安装包中检查热更新") };

  return checkHotUpdate(release, await updatesModule());
}

export async function checkHotUpdate(release: Release, updates: typeof ExpoUpdates): Promise<UpdateStatus> {
  if (!updates.isEnabled || updates.runtimeVersion !== release.version + '(' + release.build + ')')
    return { kind: 'message', message: tr("当前安装包与此热更新不兼容") };
  const runningId = updates.updateId?.toLowerCase();
  if (runningId === release.id) return { kind: 'message', message: tr("已是最新版本") };
  const check = await updates.checkForUpdateAsync();
  if (check.isAvailable) {
    const availableId = check.manifest.id.toLowerCase();
    if (availableId === runningId) return { kind: 'message', message: tr("已是最新版本") };
    if (availableId !== release.id) return { kind: 'message', message: tr("更新已变更，请重新检查") };
    // The endpoint reports the native version for runtime compatibility. A matching
    // OTA may carry a newer display version in its embedded public Expo config.
    if (Platform.OS === 'android') {
      const manifest = check.manifest;
      const label = 'extra' in manifest ? manifest.extra?.expoClient?.extra?.androidRelease : undefined;
      const version = label?.runtimeVersion === updates.runtimeVersion &&
        typeof label.version === 'string' && label.version.trim() ? label.version.trim() : appVersion;
      return { kind: 'ota', release: { ...release, version } };
    }
    return { kind: 'ota', release };
  }
  if (check.reason === updates.UpdateCheckResultNotAvailableReason.UPDATE_PREVIOUSLY_FAILED)
    return { kind: 'message', message: tr("此更新曾启动失败，已保留可用版本") };
  return { kind: 'message', message: tr("已是最新版本") };
}

export async function downloadRelease() {
  if (!mobileUpdatesEnabled) throw new Error(tr("当前安装包未配置更新地址"));
  if (apkTransfer?.download) return apkTransfer.download();
  const result = await (await updatesModule()).fetchUpdateAsync();
  if (!result.isNew) throw new Error(tr("更新已变更，请重新检查"));
  return result.manifest.id;
}
export async function restartWithUpdate() {
  await (await updatesModule()).reloadAsync();
}
export type ApkStatus = { phase: 'idle' | 'download' | 'ready' | 'failed'; build?: number; bytes?: number; total?: number; pendingInstall?: boolean; waiting?: '' | 'network' | 'wifi' | 'retry' };
export const apkTransfer = mobileUpdatesEnabled ? requireOptionalNativeModule<{
  download(): Promise<string | null>;
  cancelDownload?: () => Promise<boolean>;
  cancelApk?: () => Promise<boolean>;
  startApk(build: number): Promise<void>;
  apkStatus(): Promise<ApkStatus>;
  installApk(): Promise<boolean>;
}>('TickTockUpdateDownload') : null;
