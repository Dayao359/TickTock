import { appLocale, useTranslation } from '@/shared/i18n';
import { Fragment, memo, useContext, useEffect, useRef, useState } from 'react';
import { RoutineContext } from '../routines';
import { GlassActions } from '@/shared/components/ui/GlassActions';
import type { GlassActionsHandle, GlassItem } from '@/shared/components/ui/glassActionTypes';
import { useCardWiggle } from '@/shared/components/ui/useCardWiggle';
import { showDialog } from '@/shared/components/ui/AppDialog';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { randomUUID } from 'expo-crypto';
import { type GestureResponderEvent, Keyboard, View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import Transition from 'react-native-screen-transitions';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Task, TaskGroup } from '@/shared/types';
import { getTodayStr } from '@/shared/lib/taskUtils';
import { reminderClock, reminderDay } from '@/shared/lib/taskSchedule';
import { useUIStore } from '@/state/ui/useUIStore';
import { taskCardSurface } from '../taskLayout';
import { completedDay } from '../taskViews';
import { planDateLabel } from '../dailyPlan';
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
  menu?: { items: GlassItem[]; onAction: (id: string, origin: { x: number; y: number }) => void };
  list?: TaskGroup;
  selected?: boolean;
  boundaryId?: string;
  metadataRowHeight?: number;
  today?: string;
  completing?: boolean;
  onSteps?: (steps: Task['subtasks']) => Promise<void>;
  onStepFocus?: (input: TextInput | null) => void;
  sorting?: boolean;
  planView?: 'plan' | 'pick' | 'week';
}

export default memo(function TaskCard({
  task,
  onToggleComplete,
  onPress,
  menu,
  list,
  selected,
  boundaryId,
  metadataRowHeight,
  today = getTodayStr(),
  completing = false,
  onSteps,
  onStepFocus,
  sorting = false,
  planView,
}: TaskCardProps) {
  const tr = useTranslation();
  const Card = boundaryId ? TaskCardBoundary : Pressable;
  const choosing = selected !== undefined;
  const routines = useContext(RoutineContext);
  const template = routines?.items.find(t => t.lastTask === task.id);
  const [open, setOpen] = useState(false);
  const [insertAfter, setInsertAfter] = useState<string>();
  const input = useRef<TextInput>(null);
  const [draft, setDraft] = useState('');
  const inserting = useRef(false);
  const inserted = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!inserted.current || !task.subtasks.some(s => s.id === inserted.current)) return;
    inserted.current = undefined;
    setInsertAfter(undefined);
    setDraft('');
  }, [task.subtasks]);
  const expandable = !!onSteps && !sorting && !choosing && !task.deleted &&
    planView !== 'pick' && planView !== 'week' && (!!task.subtasks.length || !!template || open);
  const expanded = expandable && open;
  const doneCount = task.subtasks.filter(s => s.completed).length;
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
      name={planView === 'pick' ? 'add-circle-outline' : restoring ? 'arrow-undo-outline' : choosing ? (checked ? 'checkbox' : 'square-outline') : checked ? 'checkmark-circle' : 'ellipse-outline'}
      size={restoring ? 20 : 23}
      style={metadataRowHeight === undefined ? undefined : styles.checkboxIcon}
      color={restoring || planView === 'pick' ? blue : checked ? (choosing ? '#3B82F6' : '#16A37E') : '#9CA3AF'}
    />
  );
  const isOverdue =
    task.date && !completed && task.date < today;
  const daysLate = isOverdue && (Date.parse(today) - Date.parse(task.date)) / 86_400_000;
  const dateDisplay = completedTime
    ? (completedDate !== today ? completedDate.slice(5) + ' ' : '') + tr('{0} 完成', completedTime)
    : daysLate ? tr('逾期 {0} 天', daysLate)
    : planView && !task.date ? tr('无截止日期')
    : task.date === today ? (list && !planView ? '' : tr('今天'))
    : planView === 'plan' || planView === 'pick'
      ? task.date.slice(5) + ' ' + planDateLabel(task.date, appLocale(), 'weekday')
      : task.date.slice(5);
  const centerTitle = metadataRowHeight !== undefined && !dateDisplay && !task.reminder && !list && task.repeat === 'none';
  const priority = !completed && PRIORITY_CONFIG[task.priority];
  const priorityBadge = priority && (
    <View className={`px-1.5 py-0.5 rounded ${priority.bg}`}>
      <Text className={`text-[10px] font-medium ${priority.text}`}>{tr(priority.label)}</Text>
    </View>
  );
  async function insertStep() {
    const title = draft.trim();
    if (!title || !onSteps || inserting.current || task.completed) return;
    const index = task.subtasks.findIndex(step => step.id === insertAfter);
    if (index < 0 && task.subtasks.length) return;
    Keyboard.dismiss();
    const subtasks = [...task.subtasks];
    const id = randomUUID();
    subtasks.splice(index + 1, 0, { id, title, completed: false });
    inserted.current = id;
    inserting.current = true;
    try { await onSteps(subtasks); }
    finally { inserting.current = false; }
  }
  const stepInput = () => <View style={styles.step}>
    <TextInput ref={input} autoFocus={!!insertAfter} value={draft} onChangeText={setDraft} maxLength={200}
      onFocus={() => onStepFocus?.(input.current)} onBlur={() => onStepFocus?.(null)}
      placeholder={tr('步骤名称')} accessibilityLabel={tr('步骤名称')} placeholderTextColor={muted}
      style={{ color: isDark ? '#EEF3FC' : '#1F2937', flex: 1, minHeight: 42 }}
      returnKeyType="done" onSubmitEditing={insertStep} />
    <Pressable style={styles.more} accessibilityRole="button" accessibilityLabel={tr('添加')}
      disabled={!draft.trim()} onPress={insertStep}>
      <Ionicons name="checkmark" color={draft.trim() ? blue : muted} size={20} />
    </Pressable>
    {!!task.subtasks.length && <Pressable style={styles.more} accessibilityRole="button" accessibilityLabel={tr('取消')}
      onPress={() => { Keyboard.dismiss(); setInsertAfter(undefined); setDraft(''); }}>
      <Ionicons name="close" color={muted} size={18} />
    </Pressable>}
  </View>;
  const anchor = useRef<View>(null);
  const { feedback, wiggle } = useCardWiggle();
  const actions = useRef<GlassActionsHandle>(null);
  const origin = useRef({ x: 0, y: 0 });
  function showActions(x: number, y: number) {
    origin.current = { x, y };
    actions.current?.open(x, y);
  }
  const hold = menu && !sorting ? (event?: GestureResponderEvent) => {
    wiggle();
    Keyboard.dismiss();
    const point = event?.nativeEvent;
    if (point) showActions(point.pageX, point.pageY);
    else anchor.current?.measureInWindow((x, y, w, h) => showActions(x + w / 2, y + h / 2));
  } : undefined;

  return (
    <Animated.View ref={anchor} collapsable={false} style={[feedback, expanded && [taskCardSurface, {
      backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
      borderWidth: 1, borderColor: isDark ? '#364154' : '#F3F4F6',
    }]]}>
      <Card
        id={boundaryId ?? task.id}
        accessibilityRole="button"
        accessibilityLabel={task.title}
        onPress={() => {
          if (!expandable) return onPress(task.id, anchor.current);
          if (input.current?.isFocused()) Keyboard.dismiss();
          setOpen(v => !v);
        }}
        accessibilityState={expandable ? { expanded } : undefined}
        delayLongPress={450}
        onLongPress={hold}
        accessibilityActions={hold ? [{ name: 'longpress', label: tr('卡片操作') }] : undefined}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'longpress') hold?.();
        }}
        style={[
          styles.card,
          sorting && { paddingRight: 114 },
          {
            backgroundColor: selected
              ? isDark ? '#203250' : '#F2F7FF'
              : isDark
                ? '#1F2937'
                : '#FFFFFF',
            borderWidth: 1,
            borderColor: selected ? '#3B82F6' : isDark ? 'rgba(75,85,99,0.3)' : '#F3F4F6',
          },
          expanded && { elevation: 0, shadowOpacity: 0, borderWidth: 0 },
          expandable && { paddingRight: 5, gap: 7 },
        ]}
      >
        {/* Checkbox */}
        <Pressable
          accessibilityRole={restoring || planView === 'pick' ? 'button' : 'checkbox'}
          delayLongPress={450}
          onLongPress={hold}
          accessibilityState={restoring ? undefined : { checked }}
          accessibilityLabel={`${planView === 'pick' ? tr('加入今日计划') : restoring ? tr('恢复') : choosing ? tr("选择") : task.completed ? tr('取消完成') : tr("标记完成")} ${task.title}`}
          onPress={(event) => {
            event.stopPropagation();
            if (planView === 'pick') onPress(task.id, anchor.current);
            else onToggleComplete(task.id);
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
              style={[styles.metadata, { minHeight: metadataRowHeight }, sorting && styles.sortMetadata]}
            >
              {!!dateDisplay && (
                <Text style={[styles.caption, { color: isOverdue ? red : muted }]}>{dateDisplay}</Text>
              )}
              {!!task.reminder && !completed && <Reminder task={task} muted={muted} red={red} blue={blue} />}
              {!!early && <Text style={[styles.caption, { color: isDark ? '#62D7B0' : '#128365' }]}>{tr('提前完成')}</Text>}
              {planView === 'week' && <Text style={[styles.caption, { color: blue }]}>{tr('今日计划')}</Text>}
              {list && <View style={[styles.pair, styles.source, sorting && { flexShrink: 1 }]}>
                <View style={[styles.dot, { backgroundColor: list.color || '#3B82F6' }]} />
                <Text numberOfLines={1} style={[styles.caption, { flexShrink: 1, color: muted }]}>{list.label}</Text>
              </View>}
              {priorityBadge}
              {template && <Ionicons name="repeat-outline" size={15} accessibilityLabel={tr('每日例程')} color={muted} />}
              {task.repeat !== 'none' && <Ionicons name="repeat-outline" size={15}
                accessibilityLabel={tr("重复频率")} color={isDark ? '#9CA3AF' : '#64748B'} />}
            </View>
          )}
        </View>

        {expandable && <>
          <View style={styles.pair}>
            <Text style={{ color: blue, fontWeight: '600', fontSize: 13 }}>{doneCount}/{task.subtasks.length}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('更多操作') + ' ' + task.title}
            style={styles.more} onPress={e => { e.stopPropagation(); onPress(task.id, anchor.current); }}>
            <Ionicons name="ellipsis-horizontal" color={muted} size={18} />
          </Pressable>
        </>}
      </Card>
      {menu && <GlassActions ref={actions} items={menu.items} dark={isDark} onAction={id => menu.onAction(id, origin.current)} />}
      {expanded && <Animated.View entering={FadeIn.duration(170)} exiting={FadeOut.duration(100)} style={[styles.steps, { borderTopColor: isDark ? '#364154' : '#EDF0F4' }]}>
        {!task.subtasks.length && !task.completed && stepInput()}
        {task.subtasks.map(step => <Fragment key={step.id}><View style={styles.step}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: step.completed }}
            accessibilityLabel={step.title} disabled={completing} style={[styles.step, { flex: 1, gap: 9 }]}
            onPress={() => onSteps(task.subtasks.map(s => s.id === step.id ? { ...s, completed: !s.completed } : s))}>
            <Ionicons name={step.completed ? 'checkbox' : 'square-outline'} size={20}
              color={step.completed ? '#16A37E' : '#9CA3AF'} />
            <Text style={{ flex: 1, color: step.completed ? muted : isDark ? '#EEF3FC' : '#1F2937',
              textDecorationLine: step.completed ? 'line-through' : 'none' }}>{step.title}</Text>
          </Pressable>
          {!task.completed && <Pressable accessibilityRole="button" accessibilityLabel={tr('添加步骤') + ' ' + step.title}
            style={styles.more} onPress={() => setInsertAfter(step.id)}>
            <Ionicons name="add-circle-outline" color={blue} size={19} />
          </Pressable>}
          {!task.completed && <Pressable accessibilityRole="button" accessibilityLabel={tr('删除步骤') + ' ' + step.title}
            style={styles.more} onPress={() => showDialog(tr('删除步骤'), template
              ? tr('仅从今天的例程删除「{0}」，模板保持不变。', step.title) : tr('删除「{0}」？', step.title), [
              { text: tr('取消'), style: 'cancel' },
              { text: tr('删除'), style: 'destructive', onPress: () => void onSteps(task.subtasks.filter(s => s.id !== step.id)) },
            ])}>
            <Ionicons name="remove-circle-outline" color={muted} size={19} />
          </Pressable>}
        </View>
          {!task.completed && step.id === insertAfter && stepInput()}
        </Fragment>)}
      </Animated.View>}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  more: { width: 34, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  steps: { marginLeft: 42, marginRight: 5, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 3 },
  step: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  checkboxIcon: { includeFontPadding: false },
  sortMetadata: { flexWrap: 'nowrap', overflow: 'hidden', columnGap: 5 },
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
