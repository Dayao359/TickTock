import { useTranslation } from '@/shared/i18n';
import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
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
import {
  backgroundDownload, cancelDownload, installDownloadedApk, refreshApk, resumeUpdate,
  startApk, startUpdate, useApkTransfer, useUpdateTransfer,
} from '../updateTransfer';
import { apkTransfer } from '../mobileUpdates';
import { useUIStore } from '@/state/ui/useUIStore';

function TransferDialog() {
  // Load the Expo progress listener only while the transfer dialog is mounted.
  const { useUpdates } = require('expo-updates') as typeof import('expo-updates');
  const tr = useTranslation();
  const transfer = useUpdateTransfer();
  const { status: apk, error: apkError, retry: apkRetry } = useApkTransfer();
  const isApk = apk.phase === 'download' || !!apkRetry;
  const phase = apkRetry ? 'failed' : isApk ? 'download' : transfer.phase;
  const error = isApk ? apkError : transfer.error;
  const { downloadProgress } = useUpdates();
  const dark = useUIStore((s) => s.isDark);
  const accent = dark ? '#95BAFF' : '#245FE3';
  const [hint, setHint] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelFailed, setCancelFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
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
  const dismiss = () => {
    if (retrying) return;
    if (apkRetry) useApkTransfer.setState({ retry: null });
    else useUpdateTransfer.setState({ phase: 'idle', error: '', retryDownload: false });
  };
  const canRetry = apkRetry === 'install' || (apkRetry === 'download' ? !!apk.build : transfer.retryDownload);
  async function retry() {
    if (retrying) return;
    setRetrying(true);
    setCancelFailed(false);
    setHint(false);
    try {
      if (apkRetry === 'install') await installDownloadedApk();
      else if (apkRetry === 'download' && apk.build) await startApk(apk.build);
      else await startUpdate();
    } catch {
      useApkTransfer.setState({ error: tr("安装包下载失败，请重试") });
    } finally {
      setRetrying(false);
    }
  }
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
      <SafeAreaView style={styles.backdrop} accessibilityViewIsModal>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={notify} />
        <View
          accessible={false}
          style={[styles.card, { backgroundColor: dark ? '#202A39' : '#FFFFFF' }]}
        >
          <View style={styles.row}>
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: dark ? '#F8FAFC' : '#172235' }]}
            >
              {title}
            </Text>
            {!failed && !indeterminate && <Text style={[styles.percent, { color: accent }]}>{percent}%</Text>}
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
                    { width: '40%', backgroundColor: accent },
                    movingBar,
                  ]}
                />
              ) : (
                <View style={[styles.bar, { width: `${percent}%`, backgroundColor: accent }]} />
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
                  ? tr("可在「设置 → 应用更新」查看进度")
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
                style={[styles.action, { backgroundColor: dark ? '#324054' : '#EFF3F8' }]}
              >
                <Text numberOfLines={1} adjustsFontSizeToFit
                  style={[styles.actionLabel, { color: dark ? '#E5E7EB' : '#354253' }]}>
                  {cancelLabel}
                </Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="button" accessibilityLabel={backgroundLabel} disabled={cancelling}
              accessibilityState={{ disabled: cancelling }}
              android_ripple={{ color: '#578FFF' }}
              onPress={backgroundDownload} style={[styles.action, !canCancel && styles.singleAction,
                { backgroundColor: '#2863E9' }]}>
              <Text numberOfLines={1} adjustsFontSizeToFit
                style={[styles.actionLabel, { color: '#FFFFFF' }]}>{backgroundLabel}</Text>
            </Pressable>
          </View>}
          {failed && (
            <View style={[styles.row, { justifyContent: 'flex-end', gap: 16 }]}>
              <Pressable accessibilityRole="button" disabled={retrying} onPress={dismiss} style={styles.link}>
                <Text style={{ color: dark ? '#BDC8D6' : '#536174' }}>{tr("关闭")}</Text>
              </Pressable>
              {canRetry && (
                <Pressable accessibilityRole="button" disabled={retrying} onPress={retry} style={styles.link}>
                  <Text style={[styles.percent, { color: accent }]}>
                    {apkRetry === 'install' ? tr("安装更新") : tr("重试")}
                  </Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

export default function UpdateOverlay() {
  const phase = useUpdateTransfer((s) => s.phase);
  const display = useUpdateTransfer(s => s.display);
  const apk = useApkTransfer(s => s.status.phase);
  const retry = useApkTransfer(s => s.retry);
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
  return phase === 'idle' && apk !== 'download' && !retry ? null : <TransferDialog />;
}
const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: 'rgba(16,28,49,0.36)',
  },
  card: { width: '100%', maxWidth: 380, borderRadius: 22, padding: 18, paddingTop: 21, gap: 16,
    elevation: 12, shadowColor: '#15213B' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { fontSize: 19, fontWeight: '700', flexShrink: 1 },
  percent: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  action: { flex: 1, minWidth: 0, minHeight: 46, justifyContent: 'center', paddingHorizontal: 5, borderRadius: 13, overflow: 'hidden' },
  singleAction: { flex: 0, paddingHorizontal: 16 },
  actionLabel: { textAlign: 'center', fontWeight: '600' },
});
