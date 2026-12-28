import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { appVersion } from '../mobileUpdates';
import { releaseNotes, type UpdateOffer } from '../startupUpdate';

type Props = {
  offer: UpdateOffer;
  later: () => void;
  update: () => void;
  pending: boolean;
  error: string;
};

function noteIcon(text: string): keyof typeof Ionicons.glyphMap {
  if (/重复|循环|repeat/i.test(text)) return 'repeat-outline';
  if (/提醒|闹钟|通知|reminder/i.test(text)) return 'notifications-outline';
  if (/日期|日历|调休|工作日|calendar/i.test(text)) return 'calendar-outline';
  if (/任务|清单|task/i.test(text)) return 'checkbox-outline';
  if (/修复|解决|fixed/i.test(text)) return 'build-outline';
  return 'checkmark-outline';
}

const enter = ZoomIn.duration(220).withInitialValues({ transform: [{ scale: 0.96 }] });

export default function StartupUpdateCard({ offer, later, update, pending, error }: Props) {
  const tr = useTranslation();
  const dark = useUIStore((s) => s.isDark);
  const { height, fontScale, width } = useWindowDimensions();
  const ink = dark ? '#F1F5F9' : '#17243A';
  const muted = dark ? '#BAC6D8' : '#5F6F87';
  const accent = dark ? '#95BAFF' : '#245FE3';
  const notesColor = dark ? '#2C3748' : '#F7F9FC';
  const { release, kind, downloaded } = offer;
  const notes = releaseNotes(release.notes);
  const hint = downloaded ? tr('安装包已下载，安装时需要系统确认')
    : kind === 'apk' ? tr('下载完成后，由系统提示安装')
    : tr('应用内更新，下载完成后将重启');
  const primary = error ? tr('重试') : downloaded ? tr('安装更新') : tr('立即更新');
  const compact = width < 335 || fontScale > 1.25;
  return (
    <MotionModal transparent visible statusBarTranslucent navigationBarTranslucent
      animationType="fade" onRequestClose={later}>
      <SafeAreaView style={styles.backdrop} accessibilityViewIsModal>
        <Pressable accessible={false} testID="update-backdrop" disabled={pending}
          onPress={later} style={StyleSheet.absoluteFill} />
        <Animated.View entering={enter} style={[styles.panel, { backgroundColor: dark ? '#202A39' : '#FFFFFF' }]}>
          <View style={styles.heading}>
            <View style={styles.logo}>
              <Ionicons name="checkmark-circle-outline" size={34} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text accessibilityRole="header" style={{ color: ink, fontWeight: '700', fontSize: 20 }}>
                {tr(downloaded ? '更新已就绪' : '发现新版本')}
              </Text>
              <View style={styles.version}>
                <Text style={{ fontSize: 13, color: muted }}>TickTock {appVersion}</Text>
                {appVersion === release.version ? (
                  <Text style={{ fontSize: 13, color: accent, fontWeight: '600' }}>
                    {tr(kind === 'ota' ? '热更新' : '安装包更新')}
                  </Text>
                ) : (
                  <>
                    <Ionicons name="arrow-forward" size={15} color={muted} />
                    <Text style={{ fontSize: 13, color: accent, fontWeight: '700' }}>{release.version}</Text>
                  </>
                )}
              </View>
            </View>
          </View>
          {!!notes.length && (
            <View style={{ flexShrink: 1 }}>
              <EdgeScrollView edgeColor={notesColor} edgeRadius={styles.notes.borderRadius}
                style={[styles.notes, {
                  maxHeight: Math.min(height * 0.38, 260), backgroundColor: notesColor,
                }]} contentContainerStyle={{ gap: 12, paddingHorizontal: 12, paddingVertical: 14 }}>
                {notes.map((note, index) => (
                  <View key={index} style={{ flexDirection: 'row', gap: 9 }}>
                    <Ionicons name={noteIcon(note)} size={17} color={accent} style={{ marginTop: 1 }} />
                    <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: ink }}>{note}</Text>
                  </View>
                ))}
              </EdgeScrollView>
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Ionicons name={error ? 'alert-circle-outline' : downloaded ? 'shield-checkmark-outline'
              : kind === 'apk' ? 'download-outline' : 'sync-outline'} size={15} color={muted} />
            <Text accessibilityLiveRegion="polite"
              style={{ flex: 1, fontSize: 12, lineHeight: 18, color: error ? (dark ? '#FFADAD' : '#AB3030') : muted }}>
              {error || hint}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable accessibilityRole="button" disabled={pending} onPress={later}
              android_ripple={{ color: dark ? '#465571' : '#DDE5F0' }}
              style={[styles.button, { backgroundColor: dark ? '#324054' : '#EFF3F8' }]}>
              <Text style={{ fontWeight: '600', color: ink, fontSize: compact ? 14 : 15 }}>{tr('稍后提醒')}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={pending} onPress={update}
              accessibilityState={{ busy: pending, disabled: pending }}
              android_ripple={{ color: '#578FFF' }}
              style={[styles.button, { backgroundColor: '#2863E9', opacity: pending ? 0.65 : 1 }]}>
              <Text style={{ fontWeight: '700', color: '#FFFFFF', fontSize: compact ? 14 : 15 }}>
                {pending ? tr('正在准备…') : primary}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </SafeAreaView>
    </MotionModal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16,
    paddingVertical: 10, backgroundColor: 'rgba(16,28,49,0.36)',
  },
  panel: {
    width: '100%', maxWidth: 380, maxHeight: '100%', padding: 18, paddingTop: 21, gap: 16,
    borderRadius: 22, elevation: 12, shadowColor: '#15213B',
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 3 },
  logo: {
    width: 49, height: 49, alignItems: 'center', justifyContent: 'center', borderRadius: 16,
    backgroundColor: '#3072F7', shadowColor: '#2563EB', elevation: 4,
  },
  version: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  notes: { flexGrow: 0, flexShrink: 1, borderRadius: 14 },
  button: {
    flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 5, paddingVertical: 8, borderRadius: 13, overflow: 'hidden',
  },
});
