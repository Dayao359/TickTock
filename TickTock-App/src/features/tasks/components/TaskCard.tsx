import { useTranslation } from '@/shared/i18n';
import { memo, useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import Transition from 'react-native-screen-transitions';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Task, TaskGroup } from '@/shared/types';
import { getTodayStr } from '@/shared/lib/taskUtils';
import { reminderClock, reminderDay } from '@/shared/lib/taskSchedule';
import { useUIStore } from '@/state/ui/useUIStore';
import { taskCardSurface } from '../taskLayout';
import { completedDay } from '../taskViews';
import { CompletingCheck, CompletingTitle } from './AgendaCompletion';

// Use the same responder system as the checkbox inside the card.
const TaskCardBoundary = Transition.createBoundaryComponent(Pressable);
const metadataGap = 3;

const PRIORITY_CONFIG: Record<string, { bg: string; text: string; label: string }> = {
  high: { bg: 'bg-red-50', text: 'text-red-600', label: '高' },
  medium: { bg: 'bg-yellow-50', text: 'text-yellow-600', label: '中' },
};

function Reminder({ task, muted, red, blue }: { task: Task; muted: string; red: string; blue: string }) {
  const time = Date.parse(task.reminder);
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!Number.isFinite(time) || time <= Date.now()) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => {
      const remaining = time - Date.now();
      if (remaining <= 0) refresh(n => n + 1);
      else timer = setTimeout(wake, Math.min(remaining + 50, 2_147_483_647));
    };
    wake();
    return () => clearTimeout(timer);
  }, [time]);
  if (!Number.isFinite(time)) return null;
  let label: string;
  try {
    const day = reminderDay(task.reminder, task.scheduleZone);
    label = (day === task.date ? '' : day.slice(5) + ' ') + reminderClock(task.reminder, task.scheduleZone);
  } catch {
    return <Ionicons name="notifications-outline" size={14} color={muted} />;
  }
  const color = time <= Date.now() ? red : blue;
  return <View style={styles.pair}>
    <Ionicons name="notifications-outline" size={13} color={color} />
    <Text style={[styles.caption, { color }]}>{label}</Text>
  </View>;
}

interface TaskCardProps {
  task: Task;
  onToggleComplete: (id: string) => void;
  onPress: (id: string, source: View | null) => void;
  onLongPress?: (task: Task) => void;
  list?: TaskGroup;
  selected?: boolean;
  boundaryId?: string;
  metadataRowHeight?: number;
  today?: string;
  completing?: boolean;
}

export default memo(function TaskCard({
  task,
  onToggleComplete,
  onPress,
  onLongPress,
  list,
  selected,
  boundaryId,
  metadataRowHeight,
  today = getTodayStr(),
  completing = false,
}: TaskCardProps) {
  const tr = useTranslation();
  const Card = boundaryId ? TaskCardBoundary : Pressable;
  const choosing = selected !== undefined;
  const checked = selected ?? task.completed;
  const restoring = task.deleted && !choosing;
  const isDark = useUIStore((s) => s.isDark);
  const muted = isDark ? '#AAB7CA' : '#667388';
  const red = isDark ? '#FF929D' : '#CB424A';
  const blue = isDark ? '#8FB6FF' : '#2765DB';
  const completed = task.completed && !completing;
  const completedDate = completed ? completedDay(task) : '';
  const completedTime = completedDate && task.completedAt ? reminderClock(task.completedAt) : '';
  const early = completedDate && task.date && completedDate < task.date;
  const checkbox = (
    <Ionicons
      name={restoring ? 'arrow-undo-outline' : choosing ? (checked ? 'checkbox' : 'square-outline') : checked ? 'checkmark-circle' : 'ellipse-outline'}
      size={restoring ? 20 : 23}
      style={metadataRowHeight === undefined ? undefined : styles.checkboxIcon}
      color={restoring ? blue : checked ? (choosing ? '#3B82F6' : '#16A37E') : '#9CA3AF'}
    />
  );
  const isOverdue =
    task.date && !completed && task.date < today;
  const daysLate = isOverdue && (Date.parse(today) - Date.parse(task.date)) / 86_400_000;
  const dateDisplay = completedTime
    ? (completedDate !== today ? completedDate.slice(5) + ' ' : '') + tr('{0} 完成', completedTime)
    : daysLate ? tr('逾期 {0} 天', daysLate)
    : task.date === today ? (list ? '' : tr('今天')) : task.date.slice(5);
  const centerTitle = metadataRowHeight !== undefined && !dateDisplay && !task.reminder && !list && task.repeat === 'none';
  const priority = !completed && PRIORITY_CONFIG[task.priority];
  const priorityBadge = priority && (
    <View className={`px-1.5 py-0.5 rounded ${priority.bg}`}>
      <Text className={`text-[10px] font-medium ${priority.text}`}>{tr(priority.label)}</Text>
    </View>
  );
  const anchor = useRef<View>(null);
  const canSelect = !!onLongPress && !choosing;
  // Pressability rechecks this handler on release. Keep it while selecting so
  // lifting the finger cannot undo the selection or trigger a quick restore.
  const hold = canSelect || choosing ? () => { if (canSelect) onLongPress(task); } : undefined;

  return (
    <View ref={anchor} collapsable={false}>
      <Card
        id={boundaryId ?? task.id}
        accessibilityRole="button"
        accessibilityLabel={task.title}
        onPress={() => onPress(task.id, anchor.current)}
        delayLongPress={450}
        onLongPress={hold}
        accessibilityActions={canSelect ? [{ name: 'longpress', label: tr('批量操作') }] : undefined}
        onAccessibilityAction={({ nativeEvent }) => {
          if (canSelect && nativeEvent.actionName === 'longpress') onLongPress(task);
        }}
        style={[
          styles.card,
          {
            backgroundColor: selected
              ? isDark ? '#203250' : '#F2F7FF'
              : isDark
                ? '#1F2937'
                : '#FFFFFF',
            borderWidth: 1,
            borderColor: selected ? '#3B82F6' : isDark ? 'rgba(75,85,99,0.3)' : '#F3F4F6',
          },
        ]}
      >
        {/* Checkbox */}
        <Pressable
          accessibilityRole={restoring ? 'button' : 'checkbox'}
          delayLongPress={450}
          onLongPress={task.deleted ? hold : undefined}
          accessibilityState={restoring ? undefined : { checked }}
          accessibilityLabel={`${restoring ? tr('恢复') : choosing ? tr("选择") : task.completed ? tr('取消完成') : tr("标记完成")} ${task.title}`}
          onPress={(event) => {
            event.stopPropagation();
            onToggleComplete(task.id);
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          className="self-center"
        >
          {completing ? <CompletingCheck>{checkbox}</CompletingCheck> : checkbox}
        </Pressable>

        {/* Content */}
        <View
          className={centerTitle ? 'flex-1 min-w-0 flex-row items-center gap-2' : 'flex-1 min-w-0'}
          style={centerTitle ? { paddingVertical: (metadataRowHeight + metadataGap) / 2 } : undefined}
        >
          {completing ? <CompletingTitle title={task.title} dark={isDark} /> : (
            <Text
              className={`shrink text-base font-medium ${task.completed ? 'line-through' : ''}`}
              style={{ color: completed ? muted : isDark ? '#E5E7EB' : '#1F2937', fontSize: 15 }}
              numberOfLines={1}
            >
              {task.title}
            </Text>
          )}

          {centerTitle ? priorityBadge : (
            <View
              style={[styles.metadata, { minHeight: metadataRowHeight }]}
            >
              {!!dateDisplay && (
                <Text style={[styles.caption, { color: isOverdue ? red : muted }]}>{dateDisplay}</Text>
              )}
              {!!task.reminder && !completed && <Reminder task={task} muted={muted} red={red} blue={blue} />}
              {!!early && <Text style={[styles.caption, { color: isDark ? '#62D7B0' : '#128365' }]}>{tr('提前完成')}</Text>}
              {list && <View style={[styles.pair, styles.source]}>
                <View style={[styles.dot, { backgroundColor: list.color || '#3B82F6' }]} />
                <Text numberOfLines={1} style={[styles.caption, { flexShrink: 1, color: muted }]}>{list.label}</Text>
              </View>}
              {priorityBadge}
              {task.repeat !== 'none' && <Ionicons name="repeat-outline" size={15}
                accessibilityLabel={tr("重复频率")} color={isDark ? '#9CA3AF' : '#64748B'} />}
            </View>
          )}
        </View>

      </Card>
    </View>
  );
});

const styles = StyleSheet.create({
  checkboxIcon: { includeFontPadding: false },
  metadata: { marginTop: metadataGap, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 2 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  source: { maxWidth: '40%' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  caption: { fontSize: 12, lineHeight: 17, fontVariant: ['tabular-nums'] },
  card: {
    ...taskCardSurface,
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 11,
    flexDirection: 'row',
    alignItems: 'center',
  },
});
