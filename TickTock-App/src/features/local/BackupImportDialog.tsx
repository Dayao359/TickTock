import { useTranslation } from '@/shared/i18n';
import { useEffect, useRef } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MotionModal as Modal } from '@/shared/components/ui/MotionWindow';
import { useUIStore } from '@/state/ui/useUIStore';
import type { ImportMode } from './backupPlan';

export function BackupImportDialog({ target, count, onChoose }: {
  target: string; count: number; onChoose: (choice: ImportMode | null) => void;
}) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const progress = useSharedValue(0);
  const closing = useRef(false);
  const backdrop = useAnimatedStyle(() => ({ opacity: 0.42 * progress.value }));
  const card = useAnimatedStyle(() => ({ opacity: progress.value, transform: [{ scale: 0.08 + 0.92 * progress.value }] }));
  useEffect(() => () => cancelAnimation(progress), [progress]);
  function animate(toValue: number, finish?: () => void) {
    progress.value = withTiming(toValue, { duration: toValue ? 210 : 150,
      easing: toValue ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
    }, finished => { if (finished && finish) scheduleOnRN(finish); });
  }
  function choose(choice: ImportMode | null) {
    if (closing.current) return;
    closing.current = true;
    animate(0, () => onChoose(choice));
  }
  const ink = dark ? '#F3F4F6' : '#1F2937', muted = dark ? '#B6C1D0' : '#64748B';
  return <Modal transparent visible animationType="none" onShow={() => { if (!closing.current) animate(1); }} onRequestClose={() => choose(null)}>
    <View className="flex-1 items-center justify-center px-7" accessibilityViewIsModal>
      <Animated.View style={[{ position: 'absolute', inset: 0, backgroundColor: '#000' }, backdrop]} />
      <Pressable accessible={false} onPress={() => choose(null)} style={{ position: 'absolute', inset: 0 }} />
      <Animated.View style={[{ width: '100%', maxWidth: 380, padding: 22, borderRadius: 24, backgroundColor: dark ? '#1F2937' : '#FFF' }, card]}>
        <Text accessibilityRole="header" style={{ fontSize: 20, fontWeight: '700', color: ink }}>{tr("导入备份")}</Text>
        <Text style={{ marginVertical: 12, color: muted }}>{tr('将 {0} 条记录导入{1}', count, target)}</Text>
        {([
          ['overwrite', tr("覆盖模式"), tr("更新相同记录，补入缺少的记录，其余保留。")],
          ['append', tr("新增模式"), tr("每条都添加为新记录，允许重复。")],
        ] as const).map(([mode, title, detail]) => <Pressable key={mode} accessibilityRole="button" onPress={() => choose(mode)}
          style={{ marginTop: 8, padding: 14, borderRadius: 14, backgroundColor: dark ? '#29374A' : '#F2F5FA' }}>
          <Text style={{ color: ink, fontWeight: '600', fontSize: 16 }}>{title}</Text>
          <Text style={{ marginTop: 4, color: muted, fontSize: 13 }}>{detail}</Text>
        </Pressable>)}
        <Pressable accessibilityRole="button" onPress={() => choose(null)} style={{ alignItems: 'center', paddingTop: 18, paddingBottom: 4 }}>
          <Text style={{ color: muted, fontSize: 16 }}>{tr("取消")}</Text>
        </Pressable>
      </Animated.View>
    </View>
  </Modal>;
}
