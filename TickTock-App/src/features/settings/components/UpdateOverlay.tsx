import { useTranslation } from '@/shared/i18n';
import { useEffect, useState } from 'react';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { MotionModal as Modal } from '@/shared/components/ui/MotionWindow';
import {
  AccessibilityInfo,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { backgroundDownload, cancelDownload, refreshApk, resumeUpdate, startUpdate, useApkTransfer, useUpdateTransfer } from '../updateTransfer';
import { apkTransfer } from '../mobileUpdates';
import { useUIStore } from '@/state/ui/useUIStore';

function TransferDialog() {
  // Load the Expo progress listener only while the transfer dialog is mounted.
  const { useUpdates } = require('expo-updates') as typeof import('expo-updates');
  const tr = useTranslation();
  const transfer = useUpdateTransfer();
  const apk = useApkTransfer(s => s.status);
  const isApk = apk.phase === 'download';
  const phase = isApk ? 'download' : transfer.phase;
  const error = transfer.error;
  const { downloadProgress } = useUpdates();
  const dark = useUIStore((s) => s.isDark);
  const [hint, setHint] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelFailed, setCancelFailed] = useState(false);
  const canCancel = phase === 'download' && !!(isApk ? apkTransfer?.cancelApk : apkTransfer?.cancelDownload);
  async function cancel() {
    if (cancelling) return;
    setCancelling(true);
    setCancelFailed(false);
    try { await cancelDownload(isApk); }
    catch { setCancelFailed(true); }
    finally { setCancelling(false); }
  }
  const offset = useSharedValue(0);
  const [width, setWidth] = useState(0);
  const movingBar = useAnimatedStyle(() => ({
    transform: [{ translateX: width * (1.4 * offset.value - 0.4) }],
  }));
  const progress = isApk ? (apk.total && apk.total > 0 ? (apk.bytes || 0) / apk.total : 0) : downloadProgress;
  const activity = isApk ? apk.bytes : downloadProgress;
  useEffect(() => {
    setStalled(false);
    if (phase !== 'download') return;
    const timeout = setTimeout(() => setStalled(true), 20000);
    return () => clearTimeout(timeout);
  }, [phase, isApk, activity]);
  const waiting = isApk && apk.waiting === 'wifi' ? tr("正在等待 Wi-Fi 连接。")
    : isApk && apk.waiting === 'network' ? tr("正在等待网络连接。")
    : isApk && apk.waiting === 'retry' ? tr("下载已暂停，系统将自动重试。")
    : stalled ? tr("下载进度暂未变化，请检查网络。") : '';
  const percent =
    phase === 'download' ? Math.min(100, Math.round((progress ?? 0) * 100)) : 100;
  const indeterminate = phase === 'download' && !percent;
  useEffect(() => {
    if (!indeterminate) return;
    offset.value = 0;
    offset.value = withRepeat(withTiming(1, { duration: 1200 }), -1, false);
    return () => cancelAnimation(offset);
  }, [indeterminate, offset]);
  const failed = phase === 'failed';
  const cancelLabel = cancelling ? tr("正在取消…") : tr("取消下载");
  const backgroundLabel = tr("后台下载");
  const dismiss = () => useUpdateTransfer.setState({ phase: 'idle', error: '' });
  const notify = () => {
    if (failed) {
      dismiss();
      return;
    }
    setHint(true);
    AccessibilityInfo.announceForAccessibility(tr("正在更新，请稍后"));
  };
  const title = failed ? tr("更新未完成") : phase === 'download' ? tr("正在下载更新") : tr("更新完成");
  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={notify}
    >
      <View style={styles.backdrop} accessibilityViewIsModal>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={notify} />
        <View
          accessible={false}
          style={[styles.card, { backgroundColor: dark ? '#1F2937' : '#fff' }]}
        >
          <View style={styles.row}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: dark ? '#F8FAFC' : '#172235' }]}
            >
              {title}
            </Text>
            {!failed && !indeterminate && <Text style={styles.percent}>{percent}%</Text>}
          </View>
          {!failed && (
            <View
              accessibilityRole="progressbar"
              accessibilityLabel={tr("更新下载进度")}
              accessibilityValue={
                indeterminate ? { text: tr("下载中") } : { min: 0, max: 100, now: percent }
              }
              onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
              style={[styles.track, { backgroundColor: dark ? '#344155' : '#E5EBF3' }]}
            >
              {indeterminate ? (
                <Animated.View
                  style={[
                    styles.bar,
                    { width: '40%' },
                    movingBar,
                  ]}
                />
              ) : (
                <View style={[styles.bar, { width: `${percent}%` }]} />
              )}
            </View>
          )}
          <Text
            accessibilityLiveRegion="polite"
            style={{ color: dark ? '#BDC8D6' : '#536174', lineHeight: 21 }}
          >
            {cancelFailed && canCancel ? tr("取消下载失败，请重试") : failed
              ? error
              : waiting || (hint
                ? tr("正在更新，请稍后")
                : phase === 'download'
                  ? tr("选择后台下载后，可在「应用更新」查看进度。")
                  : tr("正在应用更新…"))}
          </Text>
          {phase === 'download' && <View style={styles.actions}>
            {canCancel && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={cancelLabel}
                accessibilityState={{ disabled: cancelling }}
                disabled={cancelling}
                onPress={cancel}
                android_ripple={{ color: dark ? '#475469' : '#D4DEE9' }}
                style={[styles.action, { backgroundColor: dark ? '#2C3747' : '#EFF2F6' }]}
              >
                <Text numberOfLines={1} adjustsFontSizeToFit
                  style={[styles.actionLabel, { color: dark ? '#E5E7EB' : '#354253' }]}>
                  {cancelLabel}
                </Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel={backgroundLabel} disabled={cancelling}
              accessibilityState={{ disabled: cancelling }}
              android_ripple={{ color: dark ? '#345579' : '#C8DFFA' }}
              onPress={backgroundDownload} style={[styles.action, !canCancel && styles.singleAction,
                { backgroundColor: dark ? '#213952' : '#E2EEFF' }]}>
              <Text numberOfLines={1} adjustsFontSizeToFit
                style={[styles.actionLabel, { color: dark ? '#93B9FF' : '#2462BC' }]}>{backgroundLabel}</Text>
            </Pressable>
          </View>}
          {failed && (
            <View style={[styles.row, { justifyContent: 'flex-end', gap: 16 }]}>
              <Pressable accessibilityRole="button" onPress={dismiss} style={styles.link}>
                <Text style={{ color: dark ? '#BDC8D6' : '#536174' }}>{tr("关闭")}</Text>
              </Pressable>
              {error.startsWith(tr("下载")) && (
                <Pressable accessibilityRole="button" onPress={startUpdate} style={styles.link}>
                  <Text style={styles.percent}>{tr("重试")}</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

export default function UpdateOverlay() {
  const phase = useUpdateTransfer((s) => s.phase);
  const display = useUpdateTransfer(s => s.display);
  const apk = useApkTransfer(s => s.status.phase);
  useEffect(() => {
    if (apk !== 'download') return;
    const timer = setInterval(refreshApk, 650);
    return () => clearInterval(timer);
  }, [apk]);
  useEffect(() => {
    void refreshApk();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') { void resumeUpdate(); void refreshApk(); }
    });
    return () => sub.remove();
  }, []);
  if (display === 'background' || (phase === 'ready' && display === 'viewing')) return null;
  return phase === 'idle' && apk !== 'download' ? null : <TransferDialog />;
}
const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: 'rgba(16,24,40,0.38)',
  },
  card: { width: '100%', maxWidth: 380, borderRadius: 22, padding: 22, gap: 16 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '600' },
  percent: { color: '#3978D8', fontWeight: '600', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: '#3978D8' },
  link: { paddingVertical: 10, paddingHorizontal: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  action: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center', paddingHorizontal: 6, borderRadius: 12, overflow: 'hidden' },
  singleAction: { flex: 0, paddingHorizontal: 16 },
  actionLabel: { textAlign: 'center', fontWeight: '600' },
});
