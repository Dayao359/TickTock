import { useTranslation } from '@/shared/i18n';
import { memo } from 'react';
import { ActionCard, type GlassItem } from '@/shared/components/ui/ActionCard';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { TaskGroup } from '@/shared/types';
import { defaultListId } from '../taskViews';
import { taskCardSurface } from '../taskLayout';
import { useUIStore } from '@/state/ui/useUIStore';

const RING_LENGTH = 2 * Math.PI * 19;

export function ListProgressRing({
  taskCount,
  completedCount,
  color,
}: {
  taskCount: number;
  completedCount: number;
  color: string;
}) {
  const isDark = useUIStore((s) => s.isDark);
  const progress = taskCount ? completedCount / taskCount : 0;
  return (
    <View style={styles.ring}>
      <Svg
        width={44}
        height={44}
        viewBox="0 0 44 44"
        accessible={false}
        style={StyleSheet.absoluteFill}
      >
        <Circle
          cx={22}
          cy={22}
          r={19}
          stroke={isDark ? '#374151' : '#E5E7EB'}
          strokeWidth={3}
          fill="none"
        />
        {progress > 0 && (
          <Circle
            cx={22}
            cy={22}
            r={19}
            stroke={color}
            strokeWidth={3}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={[RING_LENGTH, RING_LENGTH]}
            strokeDashoffset={RING_LENGTH * (1 - progress)}
            rotation={-90}
            origin="22, 22"
          />
        )}
      </Svg>
      <Text
        allowFontScaling={false}
        style={[styles.percentage, { color: isDark ? '#E5E7EB' : '#475569' }]}
      >
        {Math.round(progress * 100)}%
      </Text>
    </View>
  );
}

export type ListAction = 'rename' | 'delete';
const actions: GlassItem<ListAction>[] = [
  { id: 'rename', title: '重命名', icon: 'pencil' },
  { id: 'delete', title: '删除', icon: 'trash', destructive: true },
];
interface ListCardProps {
  list: TaskGroup;
  taskCount: number;
  completedCount: number;
  onPress: () => void;
  onAction: (action: ListAction) => void;
}

export default memo(function ListCard({
  list,
  taskCount,
  completedCount,
  onPress,
  onAction,
}: ListCardProps) {
  const tr = useTranslation();
  const color = list.color || '#3B82F6';
  const isDark = useUIStore((s) => s.isDark);

  const label = tr('{0}，共 {1} 个任务，已完成 {2} 个', list.label, taskCount, completedCount);
  const content = (
    <View
      style={[
        styles.card,
        {
          backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
          borderColor: isDark ? '#364154' : '#F3F4F6',
        },
      ]}
    >
      <ListProgressRing color={color} taskCount={taskCount} completedCount={completedCount} />
      <Text
        style={[styles.title, { color: isDark ? '#F3F4F6' : '#1F2937' }]}
        numberOfLines={3}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {list.label}
      </Text>
      <Text
        style={[
          styles.count,
          {
            color: isDark ? '#CBD5E1' : '#475569',
            backgroundColor: isDark ? '#111827' : '#F1F5F9',
          },
        ]}
        numberOfLines={1}
      >
        {completedCount}/{taskCount}
      </Text>
    </View>
  );
  return list.id === defaultListId ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityActions={[{ name: 'longpress', label: tr('重命名清单') }]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'longpress') onAction('rename');
      }}
      onPress={onPress}
      delayLongPress={450}
      onLongPress={() => onAction('rename')}
    >
      {content}
    </Pressable>
  ) : (
    <ActionCard label={label} items={actions} onPress={onPress} onAction={onAction}>
      {content}
    </ActionCard>
  );
});

const styles = StyleSheet.create({
  card: {
    ...taskCardSurface,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 11,
    flexDirection: 'row',
    alignItems: 'center',
  },
  ring: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  percentage: { fontSize: 10, fontWeight: '600', fontVariant: ['tabular-nums'] },
  title: { flex: 1, fontSize: 17, fontWeight: '400' },
  count: {
    overflow: 'hidden',
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
});
