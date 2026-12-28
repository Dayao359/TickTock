import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { PlanContext } from '../useDailyPlan';
import { RoutineContext } from '../routines';
import { Dimensions, Keyboard, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { cancelAnimation, Easing, FadeInLeft, FadeInRight, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import EditorExpansion from '@/shared/components/ui/EditorExpansion';
import { ToastOverlay } from '@/shared/components/ui/Toast';
import { TaskEditor } from '../screens/TaskDetailScreen';
import { floatingMotion } from '@/shared/components/ui/floatingMotion';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import CalendarPicker from '@/shared/components/ui/CalendarPicker';
import { appLocale, useTranslation } from '@/shared/i18n';
import { isCalendarDay, reminderClock } from '@/shared/lib/taskSchedule';
import { getTodayStr } from '@/shared/lib/taskUtils';
import type { Task } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { listIdFor, taskLists } from '../taskViews';
import { canPurgeSelection } from '../trashOperations';

type Progress = { kind: 'progress'; done: number; total: number; late: number; remaining: number; early: number };
type Selection = { kind: 'plan' | 'remove' | 'purge'; tasks: Task[] };
type Detail = { kind: 'detail'; task: Task; inPlanner?: boolean };

export type TaskActionRequest = (Detail | Selection | Progress) & { origin?: { x: number; y: number } };
export type TaskActionResult =
  | { kind: 'dailyPlan'; task: Task; add: boolean }
  | { kind: 'batch' | 'toggle' | 'focus' | 'copy' | 'steps'; task: Task }
  | { kind: 'plan'; tasks: Task[]; date: string }
  | { kind: 'purge'; tasks: Task[] }
  | { kind: 'remove'; tasks: Task[] };

type Props = { request: TaskActionRequest | null; onClose: () => void; onAction: (result: TaskActionResult) => void };
type Icon = keyof typeof Ionicons.glyphMap;
type Action = { label: string; disabled?: boolean; onPress: () => void };
type Page = Detail | Selection | Progress;

function shortDate(date: string) {
  if (!isCalendarDay(date)) return '';
  if (appLocale() === 'zh-CN') {
    const [year, month, day] = date.split('-');
    return (year === getTodayStr().slice(0, 4) ? '' : year + '年') + Number(month) + '月' + Number(day) + '日';
  }
  return new Date(date + 'T12:00:00').toLocaleDateString(appLocale(), {
    month: 'short', day: 'numeric', year: date.slice(0, 4) === getTodayStr().slice(0, 4) ? undefined : 'numeric',
  });
}

function taskTime(task: Task, tr: ReturnType<typeof useTranslation>) {
  if (task.completed) {
    if (!task.completedAt || !Number.isFinite(Date.parse(task.completedAt))) return tr('已完成');
    const date = new Date(task.completedAt);
    if (appLocale() === 'zh-CN') {
      const day = date.getMonth() + 1 + '月' + date.getDate() + '日';
      return tr('{0} 完成', day + ' ' + reminderClock(task.completedAt));
    }
    return tr('{0} 完成', date.toLocaleString(appLocale(), {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }));
  }
  const due = !task.date ? tr('未设置截止日期') : task.date < getTodayStr()
    ? tr('逾期') + ' · ' + shortDate(task.date)
    : tr('{0}到期', task.date === getTodayStr() ? tr('今天') : shortDate(task.date));
  if (!task.reminder || !Number.isFinite(Date.parse(task.reminder))) return due;
  try { return due + ' · ' + reminderClock(task.reminder, task.scheduleZone); }
  catch { return due; }
}

export default function TaskActionDialog({ request, onClose, onAction }: Props) {
  if (!request || (request.kind === 'detail' && request.task.deleted)) return null;
  return <Dialog initial={request} onClose={onClose} onAction={onAction} />;
}

function Dialog({ initial, onClose, onAction }: Omit<Props, 'request'> & { initial: TaskActionRequest }) {
  const plan = useContext(PlanContext);
  const routines = useContext(RoutineContext);
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const groups = useWorkspaceStore(s => s.groups);
  const defaultLabel = useWorkspaceStore(s => s.defaultListName) ?? tr('默认清单');
  const lists = new Map(taskLists(groups, defaultLabel).map(group => [group.id, group]));
  const listFor = (task: Task) => lists.get(listIdFor(task)) ?? { label: task.group || defaultLabel, color: '#3B82F6' };
  const [page, setPage] = useState<Page>(() => initial.kind === 'purge'
    ? { kind: 'purge', tasks: initial.tasks.slice() } : initial);
  const invalidPurge = useWorkspaceStore(s => page.kind === 'purge' && !canPurgeSelection(page.tasks, s.tasks));
  const taskId = initial.kind === 'detail' ? initial.task.id : undefined;
  const currentTask = useWorkspaceStore(s => taskId ? s.tasks.find(t => t.id === taskId) : undefined);
  const panel = useRef<LayoutRectangle | null>(null);
  const [host, setHost] = useState(() => Dimensions.get('screen'));
  const [editor, setEditor] = useState<{ origin: LayoutRectangle; active: boolean }>();
  const finishEditor = useCallback(() => setEditor(undefined), []);
  function openEditor() {
    if (closing.current || editor || !panel.current) return;
    setEditor({ origin: panel.current, active: true });
  }
  function closeEditor() {
    Keyboard.dismiss();
    setEditor(state => state?.active ? { ...state, active: false } : state);
  }
  useEffect(() => {
    if (initial.kind === 'detail' && currentTask?.deleted) onClose();
  }, [currentTask?.deleted, initial, onClose]);
  const [selected, setSelected] = useState('');
  const [calendar, setCalendar] = useState(false);
  const [error, setError] = useState('');
  const [returning, setReturning] = useState(false);
  const fromCard = initial.kind === 'detail' && page.kind === 'plan';
  const started = useRef(false);
  const closing = useRef(false);
  const mounted = useRef(true);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const height = Dimensions.get('screen').height;
  const progress = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const lastHeight = useRef(0);
  const sizing = useAnimatedStyle(() => ({ height: contentHeight.value || undefined }));
  const resize = initial.kind === 'detail' && (page.kind === 'detail' || fromCard);
  function measureContent(_width: number, measured: number) {
    // Measure the scroll content, not the animated viewport. Its height is capped by the safe area.
    if (measured <= 0 || measured === lastHeight.current || closing.current) return;
    contentHeight.value = reduced || !lastHeight.current ? measured : withTiming(measured, {
      duration: 250, easing: Easing.bezier(0.2, 0, 0.2, 1),
    });
    lastHeight.current = measured;
  }
  const entering = reduced ? undefined : fromCard ? FadeInRight.duration(210).easing(Easing.bezier(0.2, 0, 0.2, 1))
    : returning && page.kind === 'detail' ? FadeInLeft.duration(210).easing(Easing.bezier(0.2, 0, 0.2, 1)) : undefined;
  const dx = initial.origin ? initial.origin.x - width / 2 : 0;
  const dy = initial.origin ? initial.origin.y - (height + insets.top - insets.bottom) / 2 : 0;
  const motion = useAnimatedStyle(() => floatingMotion(progress.value, reduced, dx, dy));
  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value * 0.38 }));
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelAnimation(progress); cancelAnimation(contentHeight); };
  }, [progress, contentHeight]);
  function begin() {
    if (started.current || closing.current) return;
    started.current = true;
    progress.value = withTiming(1, { duration: reduced ? 0 : 250, easing: Easing.bezier(0.2, 0, 0.2, 1) });
  }
  function close(result?: TaskActionResult) {
    if (closing.current) return;
    closing.current = true;
    // Keep task objects on the JS thread so callers can reject stale selections by identity.
    const finish = () => {
      if (!mounted.current) return;
      onClose();
      if (result) onAction(result);
    };
    if (reduced) { finish(); return; }
    progress.value = withTiming(0, { duration: 180, easing: Easing.in(Easing.cubic) }, finished => {
      if (finished) scheduleOnRN(finish);
    });
  }
  const dismiss = () => close();
  function back() {
    if (editor) { closeEditor(); return; }
    if (calendar) { setCalendar(false); return; }
    if (!fromCard) { dismiss(); return; }
    setError('');
    setSelected('');
    setReturning(true);
    setPage(initial);
  }
  const paper = dark ? '#1B2028' : '#FFFFFF';
  const ink = dark ? '#F3F4F6' : '#18212F';
  const muted = dark ? '#B6C1CF' : '#526175';
  const blue = dark ? '#93B4FF' : '#2563EB';
  const red = dark ? '#FF929D' : '#C52F3E';
  const green = dark ? '#62D7B0' : '#128365';
  const borderBottomColor = dark ? '#364154' : '#E3E8EF';
  const danger = page.kind === 'remove' || page.kind === 'purge';
  let title: string;
  let symbol: Icon;
  let body: ReactNode;
  let primary: Action;
  let secondary: Action | undefined = { label: tr('取消'), onPress: back };

  function option(icon: Icon, label: string, press: () => void, value?: string, checked?: boolean, destructive = false) {
    const color = destructive ? red : checked ? blue : ink;
    return <Pressable key={label} accessibilityLabel={label} accessibilityRole={checked === undefined ? 'button' : 'radio'}
      accessibilityState={{ checked }} accessibilityValue={value ? { text: value } : undefined} onPress={press}
      android_ripple={{ color: dark ? '#FFFFFF18' : '#0000000D' }}
      style={[styles.row, { borderBottomColor }]}>
      <Ionicons name={icon} size={19} color={destructive ? red : blue} />
      <Text style={[styles.rowLabel, { color, fontWeight: checked ? '600' : '400' }]}>{label}</Text>
      {!!value && <Text style={[styles.caption, { color: muted }]}>{value}</Text>}
      {checked ? <Ionicons name="checkmark" size={19} color={blue} />
        : !destructive && checked === undefined && <Ionicons name="chevron-forward" size={16} color={muted} />}
    </Pressable>;
  }
  const note = (message: string) => <Text style={[styles.note, { color: muted }]}>{message}</Text>;
  const count = (icon: Icon, color: string, label: string, n: number) => <View style={[styles.row, { borderBottomColor }]}>
    <Ionicons name={icon} size={18} color={color} />
    <Text style={[styles.rowLabel, { color: ink }]}>{label}</Text>
    <Text style={{ fontWeight: '600', color: ink }}>{tr('{0} 项', n)}</Text>
  </View>;

  if (page.kind === 'progress') {
    title = tr('今日进度');
    symbol = 'information-circle-outline';
    secondary = undefined;
    primary = { label: tr('知道了'), onPress: dismiss };
    body = <>
      {count('checkmark-circle-outline', green, tr('已完成的到期任务'), page.done)}
      {count('alert-circle-outline', red, tr('逾期未完成'), page.late)}
      {count('sunny-outline', blue, tr('今天待完成'), page.remaining)}
      <View style={styles.summary}>
        <Text style={[styles.strong, { color: blue }]}>{tr('已完成')}</Text>
        <Text style={[styles.strong, { color: blue }]}>{page.done} / {page.total}</Text>
      </View>
      {note(tr('进度包含逾期任务和今天到期的任务。改到未来的任务会从总数中扣除。'))}
      {page.early > 0 && count('trending-up-outline', green, tr('提前完成'), page.early)}
      {note(tr('提前完成的任务会出现在「今日完成」里，不计入今日进度。'))}
    </>;
  } else if (page.kind === 'detail') {
    const task = currentTask ?? page.task;
    const group = listFor(task);
    title = task.title;
    symbol = task.completed ? 'checkmark-circle-outline' : 'list-outline';
    const planned = plan?.ids.includes(task.id);
    const routine = routines?.items.find(t => t.lastTask === task.id);
    secondary = page.inPlanner ? { label: tr('取消'), onPress: dismiss }
      : { label: tr('批量操作'), onPress: () => close({ kind: 'batch', task }) };
    primary = { label: tr(task.completed ? '取消完成' : '标记完成'), onPress: () => close({ kind: 'toggle', task }) };
    body = <>
      <View style={styles.meta}>
        <View style={[styles.dot, { backgroundColor: group.color }]} />
        <Text style={[styles.caption, { color: muted }]}>{group.label}</Text>
        <Text style={[styles.caption, { color: muted }]}>{taskTime(task, tr)}</Text>
      </View>
      {option('create-outline', tr('任务详情'), openEditor)}
      {routines && !page.inPlanner && !task.completed && !task.subtasks.length && option('add-circle-outline', tr('添加步骤'), () => close({ kind: 'steps', task }))}
      {routines && !page.inPlanner && option('copy-outline', tr('保存为模板'), () => close({ kind: 'copy', task }))}
      {plan && !task.completed && option(planned ? 'arrow-undo-outline' : 'list-circle-outline',
        tr(planned ? '移出今日计划' : '加入今日计划'), () => close({ kind: 'dailyPlan', task, add: !planned }))}
      {!task.completed && option('timer-outline', tr('进入专注'), () => close({ kind: 'focus', task }))}
      {!task.completed && option('calendar-outline', tr('改期'), () => setPage({ kind: 'plan', tasks: [task] }), shortDate(task.date))}
      {option('trash-outline', routine ? tr('删除今天的例程') : tr('移至回收站'), () => setPage({ kind: 'remove', tasks: [task] }), undefined, undefined, true)}
    </>;
  } else if (page.kind === 'remove' || page.kind === 'purge') {
    const purge = page.kind === 'purge';
    title = purge ? tr('永久删除所选任务？') : tr('移至回收站？');
    symbol = 'trash-outline';
    primary = {
      label: purge ? tr('永久删除') : tr('移至回收站'),
      disabled: !page.tasks.length || invalidPurge,
      onPress: () => {
        if (purge && !canPurgeSelection(page.tasks, useWorkspaceStore.getState().tasks)) return;
        close({ kind: purge ? 'purge' : 'remove', tasks: page.tasks });
      },
    };
    body = <>
      {note(tr('共 {0} 项', page.tasks.length))}
      {!purge && page.tasks.some(task => routines?.items.some(t => t.lastTask === task.id)) &&
        note(tr('仅删除当天的例程，今天不会再次生成，模板保持不变。'))}
      <EdgeScrollView edgeColor={paper} style={{ flexGrow: 0, flexShrink: 1 }} nestedScrollEnabled>
      {page.tasks.map(task => <View key={task.id} style={[styles.row, { borderBottomColor }]}>
        <Ionicons name={task.completed ? 'checkmark-circle-outline' : 'list-outline'} size={16} color={task.completed ? green : blue} />
        <Text style={[styles.rowLabel, { color: ink }]}>{task.title}</Text>
        <Text style={[styles.caption, styles.list, { color: muted }]}>{listFor(task).label}</Text>
      </View>)}
      </EdgeScrollView>
      {invalidPurge ? <Text accessibilityRole="alert" style={[styles.note, { color: red }]}>
        {tr('选中的任务已变更，请重新选择。')}
      </Text> : note(purge ? tr('此操作不可撤销，确认删除？') : tr('任务会从原清单中移除，可在回收站恢复。'))}
    </>;
  } else {
    title = page.tasks.length > 1 ? tr('批量改期') : tr('修改截止日期');
    symbol = 'calendar-outline';
    const today = getTodayStr();
    const dates = [tr('今天'), tr('明天'), tr('后天')].map((label, i) => {
      const date = new Date(today + 'T00:00:00Z');
      date.setUTCDate(date.getUTCDate() + i);
      return { label, date: date.toISOString().slice(0, 10) };
    }).filter(({ date }) => page.tasks.some(task => task.date !== date));
    const custom = selected && !dates.some(d => d.date === selected);
    const changes = selected ? page.tasks.filter(task => task.date !== selected) : page.tasks;
    primary = { label: tr('确定改期'), disabled: !selected || selected < today || !changes.length,
      onPress: () => close({ kind: 'plan', tasks: changes, date: selected }) };
    body = <>
      {note(page.tasks.length === 1 ? page.tasks[0].title : tr('共 {0} 项', changes.length))}
      {dates.map(({ label, date }) => option('calendar-outline', label, () => {
        setError(''); setSelected(date);
      }, shortDate(date), selected === date))}
      {option('create-outline', tr('自定义日期'), () => setCalendar(true), custom ? shortDate(selected) : undefined, custom ? true : undefined)}
      {!!error && <Text style={[styles.note, { color: red }]} accessibilityRole="alert">{error}</Text>}
      {calendar && <CalendarPicker visible selectedDate={selected || today} onClose={() => setCalendar(false)}
        onSelect={date => {
          setCalendar(false);
          const invalid = date < getTodayStr() || page.tasks.every(task => task.date === date);
          setSelected(invalid ? '' : date);
          setError(invalid ? tr('请选择今天或未来的其他日期') : '');
        }} />}
    </>;
  }

  const deleting = page.kind === 'remove' || page.kind === 'purge';
  const content = (
    <Animated.View entering={entering} style={[styles.content, deleting && { flexShrink: 1 }]}>
      <View style={styles.heading}>
        <View style={[styles.symbol, { backgroundColor: danger ? dark ? '#49242A' : '#FCECEE' : dark ? '#253656' : '#E8F0FF' }]}>
          <Ionicons name={symbol} size={19} color={danger ? red : blue} />
        </View>
        <Text accessibilityRole="header" style={[styles.title, { color: ink }]}>{title}</Text>
        <View style={styles.headerButtons}>
          {fromCard && <Pressable accessibilityRole="button" accessibilityLabel={tr('返回')}
            style={styles.headerButton} onPress={back}>
            <Ionicons name="chevron-back" size={20} color={muted} />
          </Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel={tr('关闭')} style={styles.headerButton} onPress={dismiss}>
            <Ionicons name="close" size={22} color={muted} />
          </Pressable>
        </View>
      </View>
      {body}
      <ActionRow style={styles.actions} secondary={secondary} primary={primary} danger={danger} />
    </Animated.View>
  );
  return <MotionModal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none"
    onShow={begin} onRequestClose={back}>
    <View style={{ flex: 1 }} accessibilityViewIsModal onLayout={({ nativeEvent: { layout } }) => {
      setHost(prev => prev.width === layout.width && prev.height === layout.height ? prev :
        { ...prev, width: layout.width, height: layout.height });
    }}>
    <View style={[styles.center, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
      pointerEvents={editor ? 'none' : 'auto'} accessibilityElementsHidden={!!editor}
      importantForAccessibility={editor ? 'no-hide-descendants' : 'auto'}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.shade, backdrop]} />
      <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={dismiss} />
      <Animated.View key={deleting ? 'confirmation' : 'actions'} testID="task-action-panel" onLayout={e => { panel.current = e.nativeEvent.layout; }}
        style={[styles.panel, { backgroundColor: paper }, motion, resize && sizing]}>
        {deleting ? content : <EdgeScrollView key={page.kind} edgeColor={paper} edgeRadius={24}
          bounces={false} onContentSizeChange={resize ? measureContent : undefined}
          keyboardShouldPersistTaps="handled" style={[styles.clip, { flexGrow: 0 }]}>
          {content}
        </EdgeScrollView>}
      </Animated.View>
    </View>
    {editor && taskId && (
      <EditorExpansion active={editor.active} origin={editor.origin} window={host}
        background={dark ? '#111827' : '#EEF3FC'} onCollapsed={finishEditor}>
        <View style={{ flex: 1, paddingTop: insets.top }}>
          <TaskEditor id={taskId} onBack={closeEditor} />
        </View>
      </EditorExpansion>
    )}
    {!!editor && <ToastOverlay />}
    </View>
  </MotionModal>;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  shade: { backgroundColor: '#05080D' },
  panel: { width: '100%', maxWidth: 360, maxHeight: '100%', borderRadius: 24, elevation: 12,
    shadowColor: '#000', shadowOpacity: 0.17, shadowRadius: 20, shadowOffset: { width: 0, height: 7 } },
  content: { padding: 22 },
  clip: { overflow: 'hidden', borderRadius: 24 },
  headerButtons: { flexDirection: 'row', marginVertical: -6, marginRight: -11 },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  symbol: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 19, fontWeight: '700' },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginBottom: 10 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  rowLabel: { flex: 1, fontSize: 15 },
  caption: { fontSize: 13, flexShrink: 1 },
  list: { maxWidth: '40%' },
  note: { fontSize: 14, lineHeight: 21, marginVertical: 6 },
  summary: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 12 },
  strong: { fontSize: 16, fontWeight: '600' },
  actions: { marginTop: 14 },
});
