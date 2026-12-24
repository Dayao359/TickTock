import { useTranslation } from '@/shared/i18n';
import { memo, useRef } from 'react';
import { Platform, View, Text, Pressable, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { GlassActions, useCardWiggle, type GlassActionsHandle, type GlassItem } from '@/shared/components/ui/ActionCard';
import Transition from 'react-native-screen-transitions';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Task } from '@/shared/types';
import { getTodayStr } from '@/shared/lib/taskUtils';
import { useUIStore } from '@/state/ui/useUIStore';
import { CompletingCheck, CompletingTitle } from './AgendaCompletion';

// Use the same responder system as the checkbox and delete button inside the card.
const TaskCardBoundary = Transition.createBoundaryComponent(Pressable);
const metadataGap = 5.25;

export type TaskAction = 'focus' | 'rename' | 'trash' | 'batch' | 'restore' | 'permanent';
const activeActions: GlassItem<TaskAction>[] = [
  { id: 'rename', title: '重命名', icon: 'pencil' },
  { id: 'trash', title: '删除', icon: 'trash', destructive: true },
];
const listActions: GlassItem<TaskAction>[] = [
  ...activeActions, { id: 'batch', title: '批量删除', icon: 'list' },
];
const todayActions: GlassItem<TaskAction>[] = [
  { id: 'focus', title: '进入专注', icon: 'clock' }, ...activeActions,
];
const trashActions: GlassItem<TaskAction>[] = [
  { id: 'restore', title: '恢复', icon: 'undo' },
  { id: 'permanent', title: '永久删除', icon: 'trash', destructive: true },
];

const PRIORITY_CONFIG: Record<string, { bg: string; text: string; label: string }> = {
  high: { bg: 'bg-red-50', text: 'text-red-600', label: '高' },
  medium: { bg: 'bg-yellow-50', text: 'text-yellow-600', label: '中' },
  low: { bg: 'bg-blue-50', text: 'text-blue-600', label: '低' },
};

interface TaskCardProps {
  task: Task;
  onToggleComplete: (id: string) => void;
  onPress: (id: string) => void;
  selected?: boolean;
  flat?: boolean;
  boundaryId?: string;
  metadataRowHeight?: number;
  today?: string;
  onDelete?: (id: string) => void;
  showDeleteButton?: boolean;
  onAction?: (action: TaskAction, task: Task) => void;
  allowBatch?: boolean;
  allowFocus?: boolean;
  completing?: boolean;
}

export default memo(function TaskCard({
  task,
  onToggleComplete,
  onPress,
  onDelete,
  showDeleteButton,
  selected,
  flat = false,
  boundaryId,
  metadataRowHeight,
  today = getTodayStr(),
  onAction,
  allowBatch,
  allowFocus,
  completing = false,
}: TaskCardProps) {
  const tr = useTranslation();
  const Card = boundaryId ? TaskCardBoundary : Pressable;
  const choosing = selected !== undefined;
  const checked = selected ?? task.completed;
  const checkbox = (
    <Ionicons
      name={checked ? 'checkbox' : 'square-outline'}
      size={22}
      style={metadataRowHeight === undefined ? undefined : styles.checkboxIcon}
      color={checked ? (choosing ? '#3B82F6' : '#22C55E') : '#9CA3AF'}
    />
  );
  const isOverdue =
    task.date && !task.completed && task.date < today;
  const dateDisplay = task.date ? task.date.slice(5) : null; // MM-DD
  const centerTitle = metadataRowHeight !== undefined && !dateDisplay;
  const priority = PRIORITY_CONFIG[task.priority];
  const priorityBadge = priority && (
    <View className={`px-1.5 py-0.5 rounded ${priority.bg}`}>
      <Text className={`text-[10px] font-medium ${priority.text}`}>{tr(priority.label)}</Text>
    </View>
  );
  const isDark = useUIStore((s) => s.isDark);
  const menu = useRef<GlassActionsHandle>(null);
  const anchor = useRef<View>(null);
  const { feedback, wiggle } = useCardWiggle();
  const hasMenu = !!onAction && !choosing;
  const openMenu = (x: number, y: number) => {
    wiggle();
    menu.current?.open(x, y);
  };

  return (
    <Animated.View ref={anchor} collapsable={false} style={feedback}
      onTouchMove={Platform.OS === 'ios' && hasMenu ? ({ nativeEvent: e }) => menu.current?.track?.('move', e.pageX, e.pageY) : undefined}
      onTouchEnd={Platform.OS === 'ios' && hasMenu ? ({ nativeEvent: e }) => menu.current?.track?.('end', e.pageX, e.pageY) : undefined}
      onTouchCancel={Platform.OS === 'ios' && hasMenu ? () => menu.current?.track?.('cancel', 0, 0) : undefined}>
      <Card
        id={boundaryId ?? task.id}
        accessibilityRole="button"
        accessibilityLabel={task.title}
        onPress={() => onPress(task.id)}
        delayLongPress={450}
        onLongPress={hasMenu ? ({ nativeEvent }) => openMenu(nativeEvent.pageX, nativeEvent.pageY) : undefined}
        accessibilityActions={hasMenu ? [{ name: 'longpress', label: tr("卡片操作") }] : undefined}
        onAccessibilityAction={({ nativeEvent }) => {
          if (hasMenu && nativeEvent.actionName === 'longpress')
            anchor.current?.measureInWindow((x, y, w, h) => openMenu(x + w / 2, y + h / 2));
        }}
        style={[
          styles.card,
          !flat && styles.raised,
          {
            backgroundColor: task.completed && !completing
              ? isDark
                ? '#1a1f2e'
                : '#F9FAFB'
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
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={`${choosing ? tr("选择") : tr("标记完成")} ${task.title}`}
          onPress={(event) => {
            event.stopPropagation();
            onToggleComplete(task.id);
          }}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          className={metadataRowHeight === undefined ? 'mt-0.5' : 'self-center'}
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
              style={{ color: task.completed ? '#9CA3AF' : isDark ? '#E5E7EB' : '#1F2937' }}
              numberOfLines={1}
            >
              {task.title}
            </Text>
          )}

          {centerTitle ? priorityBadge : (
            <View
              className="flex-row items-center gap-2"
              style={[styles.metadata, metadataRowHeight === undefined ? { flexWrap: 'wrap' } : { minHeight: metadataRowHeight }]}
            >
              {dateDisplay && (
                <View className="flex-row items-center">
                  <Ionicons
                    name="calendar-outline"
                    size={12}
                    color={isOverdue ? '#EF4444' : '#9CA3AF'}
                  />
                  <Text className={`text-xs ml-0.5 ${isOverdue ? 'text-red-500' : 'text-gray-500'}`}>
                    {dateDisplay}
                  </Text>
                </View>
              )}
              {priorityBadge}
              {task.repeat !== 'none' && <Ionicons name="repeat-outline" size={15}
                accessibilityLabel={tr("重复频率")} color={isDark ? '#9CA3AF' : '#64748B'} />}
              {!!task.reminder && <Ionicons name="notifications-outline" size={14}
                accessibilityLabel={tr("任务提醒")} color={isDark ? '#9CA3AF' : '#64748B'} />}
            </View>
          )}
        </View>

        {/* Delete button (trash view) */}
        {showDeleteButton && onDelete && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("永久删除 {0}", task.title)}
            onPress={(event) => {
              event.stopPropagation();
              onDelete(task.id);
            }}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            className="self-center p-2"
          >
            <Ionicons name="trash-outline" size={18} color="#EF4444" />
          </Pressable>
        )}
      </Card>
      {hasMenu && (
        <GlassActions ref={menu} dark={isDark}
          items={(task.deleted ? trashActions : allowBatch ? listActions : allowFocus && !task.completed ? todayActions : activeActions).map(item => ({ ...item, title: tr(item.title) }))}
          onAction={(action) => onAction(action, task)} />
      )}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  checkboxIcon: { includeFontPadding: false },
  metadata: { marginTop: metadataGap },
  card: {
    borderRadius: 14,
    padding: 10.5,
    gap: 10.5,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  raised: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
});
