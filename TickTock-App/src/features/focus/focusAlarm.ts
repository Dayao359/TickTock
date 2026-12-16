import { requireOptionalNativeModule } from 'expo';
import { Linking, PermissionsAndroid, Platform } from 'react-native';
import { t, useLanguage } from '@/shared/i18n';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { showToast } from '@/shared/components/ui/Toast';

type FocusAlarm = {
  access(english: boolean): Promise<{ exact: boolean; channel: boolean; notifications: boolean; fullScreen: boolean }>;
  sync(id: string | null, end: number, english: boolean, dismiss: boolean): Promise<void>;
  syncFocus?(id: string | null, end: number, english: boolean, dismiss: boolean, title: string): Promise<void>;
  syncCountdowns?(owner: string, rowsJson: string, english: boolean): Promise<void>;
  takeFullScreenNotice(): Promise<boolean>;
  openSettings(kind: 'exact' | 'channel' | 'fullScreen'): Promise<void>;
};

const native = Platform.OS === 'android'
  ? requireOptionalNativeModule<FocusAlarm>('TickTockFocusAlarm')
  : null;
const english = () => useLanguage.getState().language === 'en';
let showedRuntimeNotice = false;
const shownPermissions = new Set<string>();

// Permission UI belongs to an explicit Start or Save action, never to restoring scheduled alarms.
export async function prepareAlarm(kind: 'focus' | 'countdown'): Promise<void> {
  if (Platform.OS !== 'android') return;
  if (!native || (kind === 'countdown' && !native.syncCountdowns)) {
    if (!showedRuntimeNotice) {
      showToast(t('更新安卓安装包后可启用锁屏闹钟。'), 'info');
      showedRuntimeNotice = true;
    }
    return;
  }
  try {
    let access = await native.access(english());
    if (!access.notifications && Number(Platform.Version) >= 33 && !shownPermissions.has('notifications')) {
      const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (!(await PermissionsAndroid.check(permission))) await PermissionsAndroid.request(permission);
      access = await native.access(english());
    }
    const setting = !access.notifications ? 'notifications' : !access.channel ? 'channel'
      : !access.exact ? 'exact' : !access.fullScreen ? 'fullScreen' : null;
    if (!setting || shownPermissions.has(setting)) return;
    if (setting === 'fullScreen' && !(await native.takeFullScreenNotice())) return;
    shownPermissions.add(setting);
    const messages = {
      notifications: t('允许 TickTock 发送通知，才能在锁屏时显示闹钟提醒。'),
      channel: t('请在通知设置中开启 TickTock 的闹钟通知。'),
      exact: t('允许「闹钟和提醒」后，锁屏时可准时响铃。当前提醒可能延迟。'),
      fullScreen: t('到点会通过通知提醒。也可以在系统设置中允许全屏提醒，锁屏时会显示闹钟页面。'),
    };
    showDialog(kind === 'focus' ? t('专注闹钟') : t('倒计时闹钟'), messages[setting], [
      { text: kind === 'focus' ? t('继续计时') : t('稍后设置'), style: 'cancel' },
      { text: t('打开设置'), onPress: () => {
        const open = setting === 'notifications' ? Linking.openSettings() : native.openSettings(setting);
        void open.catch(() => showToast(t('请在系统设置中查看 TickTock 的闹钟和通知权限。'), 'info'));
      } },
    ]);
  } catch {
    showToast(t('请在系统设置中查看 TickTock 的闹钟和通知权限。'), 'info');
  }
}

export async function syncFocusAlarm(
  timer: { id: string; end: number; title?: string } | null,
  options: { dismiss?: boolean } = {},
): Promise<void> {
  if (!native) return;
  try {
    const id = timer?.id ?? null;
    const end = timer?.end ?? 0;
    const dismiss = options.dismiss === true;
    if (native.syncFocus) await native.syncFocus(id, end, english(), dismiss, timer?.title ?? '');
    else await native.sync(id, end, english(), dismiss);
  } catch {
    showToast(t('系统闹钟同步失败，请检查闹钟和通知权限。'), 'error');
  }
}
