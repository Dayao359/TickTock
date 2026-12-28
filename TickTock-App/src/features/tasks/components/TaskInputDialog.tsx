import { useTranslation } from '@/shared/i18n';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Dimensions, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import { MotionModal as Modal } from '@/shared/components/ui/MotionWindow';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { MenuHost } from '@/shared/components/ui/AnchoredMenu';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import type { BatchEditor, SavedOperation } from '@/features/ai/batchEditor';
import SettingsDropdown from '@/features/settings/components/SettingsDropdown';
import TaskPriorityDropdown from './TaskPriorityDropdown';
import CalendarPicker from '@/shared/components/ui/CalendarPicker';
import EditorExpansion from '@/shared/components/ui/EditorExpansion';
import { TaskEditor, type TaskCreationInput } from '@/features/tasks/screens/TaskDetailScreen';
import { getTodayStr } from '@/shared/lib/taskUtils';
import { reminderAt, reminderClock } from '@/shared/lib/taskSchedule';
import { quadrantKeyForPriority, withQuadrantTag } from '@/shared/lib/matrixUtils';
import type { Priority, Task, TaskGroup } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { defaultListId, groupIdFor, taskLists } from '../taskViews';
import { assertScheduleSupported } from '../api/workCalendar';
import { TaskOverlayOpen } from './taskBack';

export type TaskInput =
  | { kind: 'createList'; title?: string }
  | { kind: 'createTask'; title?: string; date?: string; priority?: Priority; time?: string; groupId?: string; onCreated?: (task: Task) => void }
  | { kind: 'renameList'; group: TaskGroup }
  | { kind: 'renameTask'; task: Task };

const dialogMargin = 24;
const dialogPadding = 22;
const dialogMaxWidth = 360;
const columnGap = 12;
const dateControlSpacing = 36;
const dateTextWidth = 80;

type Origin = { x: number; y: number };
type NameEdit = {
  kind: 'renameValue'; heading: string; nameLabel: string; value: string;
  maxLength: number; save: (name: string) => Promise<void>;
};
type OpenTaskInput = (action: TaskInput, source?: Pick<View, 'measureInWindow'> | null) => void;
const TaskInputContext = createContext<OpenTaskInput | null>(null);

export function useOpenTaskInput() {
  const open = useContext(TaskInputContext);
  if (!open) throw new Error('Task input requires TaskInputHost');
  return open;
}

export function TaskInputHost({ children, overlayOpen = false }: { children: ReactNode; overlayOpen?: boolean }) {
  const [dialog, setDialog] = useState<{ action: TaskInput; origin?: Origin } | null>(null);
  const [prepared, setPrepared] = useState(false);
  const openedList = useRef(false);
  const pathname = usePathname();
  // Create the blank list form during idle time so its first layout doesn't compete with the tap.
  useEffect(() => {
    if (Platform.OS !== 'android' || pathname !== '/tasks' || dialog || openedList.current) return;
    const idle = requestIdleCallback(() => setPrepared(true));
    return () => cancelIdleCallback(idle);
  }, [pathname, dialog]);
  const close = useCallback(() => {
    setPrepared(false);
    setDialog(null);
  }, []);
  const open = useCallback<OpenTaskInput>((action, source) => {
    if (action.kind === 'createList') openedList.current = true;
    if (!source) { setDialog({ action }); return; }
    source.measureInWindow((x, y, w, h) => {
      setDialog({ action, origin: w && h ? { x: x + w / 2, y: y + h / 2 } : undefined });
    });
  }, []);
  const form = dialog ?? (prepared && pathname === '/tasks' ? { action: { kind: 'createList' } as const } : null);
  const inline = Platform.OS === 'android';
  return <TaskInputContext.Provider value={open}>
    <View style={{ flex: 1 }} importantForAccessibility={inline && dialog ? 'no-hide-descendants' : 'auto'}>
      <TaskOverlayOpen.Provider value={overlayOpen || !!dialog}>{children}</TaskOverlayOpen.Provider>
    </View>
    {form && <TaskInputDialog key={form.action.kind} {...form} visible={!!dialog} inline={inline} onClose={close} />}
  </TaskInputContext.Provider>;
}

function BatchListPicker({ id, select, disabled }: {
  id?: string; select: (value: string) => void; disabled: boolean;
}) {
  const tr = useTranslation();
  const [open, setOpen] = useState(false);
  const groups = useWorkspaceStore(s => s.groups);
  const defaultName = useWorkspaceStore(s => s.defaultListName) ?? tr('默认清单');
  const choices = taskLists(groups, defaultName);
  return <SettingsDropdown title={tr('所属清单')} edgeAligned disabled={disabled}
    value={choices.find(g => g.id === id)?.label ?? tr('请选择清单')}
    open={open} onOpen={() => { Keyboard.dismiss(); setOpen(true); }} onClose={() => setOpen(false)}
    options={choices.map(g => ({
      key: g.id, label: g.label, checked: g.id === id, onSelect: () => select(g.id),
      icon: g.id === defaultListId ? 'folder-open-outline' : 'folder-outline',
    }))} />;
}

function savedTask(task: Task): SavedOperation {
  let time = '';
  // A malformed timestamp from a provider must not turn a completed write into a retry.
  if (task.reminder) {
    try { time = reminderClock(task.reminder, task.scheduleZone); } catch { /* Omit unreadable times. */ }
  }
  return { title: task.title, groupId: task.groupId ?? undefined, date: task.date, priority: task.priority, time };
}

export default function TaskInputDialog({ action, origin, inline = false, visible = true, onClose, batch }: {
  action: TaskInput | NameEdit; origin?: Origin; inline?: boolean; visible?: boolean; onClose: () => void;
  batch?: BatchEditor;
}) {
  const tr = useTranslation();
  const isTask = action.kind === 'createTask';
  const renaming = action.kind === 'renameList' || action.kind === 'renameTask' || action.kind === 'renameValue';
  const list = action.kind === 'createList' || action.kind === 'renameList';
  const heading = action.kind === 'renameValue' ? action.heading : list ? (renaming ? tr("重命名清单") : tr("新建清单")) : (renaming ? tr("重命名任务") : tr("新建任务"));
  const nameLabel = action.kind === 'renameValue' ? action.nameLabel : list ? tr("清单名称") : tr("任务名称");
  const [name, setName] = useState(action.kind === 'renameValue' ? action.value : action.kind === 'renameList' ? action.group.label : action.kind === 'renameTask' ? action.task.title : action.title ?? '');
  const [date, setDate] = useState(() => isTask && action.date ? action.date : getTodayStr());
  const [priority, setPriority] = useState<Priority>(isTask && action.priority ? action.priority : 'none');
  // Undefined means the prerequisite was skipped. An explicit choice of the built-in list is distinct.
  const [selectedList, setSelectedList] = useState(() =>
    batch?.groupId ?? (isTask ? action.groupId : undefined) ?? (batch?.requireGroup ? undefined : defaultListId));
  const clock = isTask ? action.time : undefined;
  const reminder = clock && date ? reminderAt(date + 'T' + clock + ':00') : '';
  const [calendar, setCalendar] = useState(false);
  const [showPriorities, setShowPriorities] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [animating, setAnimating] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [editorOrigin, setEditorOrigin] = useState<LayoutRectangle>();
  const [editorWindow, setEditorWindow] = useState({ width: 0, height: 0 });
  const host = useRef<View>(null);
  const card = useRef<View>(null);
  const creationInput = useRef<TaskCreationInput>(null);
  const locked = useRef(false);
  const progress = useSharedValue(0);
  const started = useRef(false);
  const laidOut = useRef(false);
  const mounted = useRef(true);
  const router = useRouter();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const dialogWidth = Math.min(width - 2 * dialogMargin, dialogMaxWidth);
  const dateColumnWidth = (dialogWidth - 2 * dialogPadding - columnGap) / 2;
  const stackQuickFields = dateColumnWidth < dateControlSpacing + dateTextWidth * fontScale;
  const quickColumns = stackQuickFields ? styles.stacked : styles.columns;
  const quickColumn = stackQuickFields ? undefined : styles.column;
  const screenHeight = Dimensions.get('screen').height;
  const dx = (origin?.x ?? width - 70) - width / 2;
  const dy = (origin?.y ?? screenHeight - insets.bottom - 122) - (screenHeight + insets.top - insets.bottom) / 2;
  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value * 0.38 }));
  const motion = useAnimatedStyle(() => {
    const remaining = 1 - progress.value;
    return { opacity: progress.value, transform: [
      { translateX: renaming || reduced ? 0 : dx * remaining },
      { translateY: renaming || reduced ? 0 : dy * remaining },
      { scale: 1 - (reduced ? 0 : renaming ? 0.18 : 0.86) * remaining },
    ] };
  });
  const dark = useUIStore(s => s.isDark);
  const paper = dark ? '#1B2028' : '#FFFFFF';
  const ink = dark ? '#F3F4F6' : '#18212F';
  const muted = dark ? '#B6C1CF' : '#526175';
  const field = dark ? '#11161D' : '#F5F7FA';
  const brand = dark ? '#93B4FF' : '#2563EB';
  const canSave = !busy && !!name.trim();
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelAnimation(progress); };
  }, [progress]);

  const finishOpening = useCallback(() => {
    if (!mounted.current || locked.current) return;
    setAnimating(false);
  }, []);
  const startOpening = useCallback(() => {
    if (!visible || started.current || locked.current) return;
    started.current = true;
    progress.value = withTiming(1, { duration: reduced ? 0 : 250, easing: Easing.bezier(0.2, 0, 0.2, 1) }, finished => {
      if (finished) scheduleOnRN(finishOpening);
    });
  }, [visible, progress, reduced, finishOpening]);
  useLayoutEffect(() => {
    if (inline && laidOut.current) startOpening();
  }, [inline, startOpening]);
  const close = useCallback((after?: () => void) => {
    if (locked.current) return;
    locked.current = true;
    setAnimating(true);
    const finish = () => {
      if (!mounted.current) return;
      Keyboard.dismiss();
      onClose();
      after?.();
    };
    progress.value = withTiming(0, { duration: reduced ? 0 : 180, easing: Easing.in(Easing.cubic) }, finished => {
      if (finished) scheduleOnRN(finish);
    });
  }, [onClose, progress, reduced]);
  const closeEditor = useCallback(() => {
    if (locked.current) return;
    Keyboard.dismiss();
    setExpanded(false);
  }, []);
  useEffect(() => {
    if (!inline || !visible) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (expanded) closeEditor();
      else close();
      return true;
    });
    return () => back.remove();
  }, [inline, visible, expanded, closeEditor, close]);
  async function save() {
    if (locked.current || !canSave) return;
    if (batch && !batch.canSave()) return;
    const details = creationInput.current?.();
    if (creationInput.current && !details) {
      setError(tr("正在处理附件，请稍后再试。"));
      return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    const title = name.trim();
    const store = useWorkspaceStore.getState();
    let saved: SavedOperation = { title };
    try {
      switch (action.kind) {
        case 'renameValue': await action.save(title); break;
        case 'renameList': await store.renameGroup(action.group.id, title); break;
        case 'renameTask': if (!await store.renameTask(action.task.id, title)) throw Error(); break;
        case 'createList': {
          if (batch && taskLists(store.groups, store.defaultListName ?? tr('默认清单')).some(g => g.label.trim() === title)) {
            throw Error(tr('已有同名清单，请改名或跳过此项。'));
          }
          const group = await store.addGroup(title);
          if (!group) throw Error();
          saved = { title: group.label, groupId: group.id };
          break;
        }
        case 'createTask': {
          if (details) await assertScheduleSupported(details.details);
          if (!mounted.current) return;
          if (batch && details && !batch.canSave()) throw Error(tr('用户或权限已变化，请重试。'));
          if (batch && (!selectedList || (selectedList !== defaultListId &&
            !useWorkspaceStore.getState().groups.some(g => g.id === selectedList)))) {
            throw Error(tr('请先选择所属清单，或返回创建清单。'));
          }
          const groupId = batch ? groupIdFor(selectedList) : details ? details.groupId : groupIdFor(action.groupId);
          const task = await store.addTask(title, groupId, details?.details ?? {
            date, priority, ...(reminder ? { reminder } : {}), content: '', attachments: [], tags: withQuadrantTag([], quadrantKeyForPriority(priority)),
          });
          if (!task) throw Error();
          if (batch) saved = savedTask(task);
          else action.onCreated?.(task);
          break;
        }
      }
    } catch (cause) {
      locked.current = false;
      setBusy(false);
      setError((action.kind === 'createTask' || batch) && cause instanceof Error && cause.message ? cause.message : tr("保存失败，请重试"));
      return;
    }
    if (batch) {
      if (mounted.current) {
        Keyboard.dismiss();
        batch.onSaved(saved);
      }
      return;
    }
    locked.current = false;
    close();
  }
  function openDetails() {
    if (action.kind !== 'createTask') return;
    const params = { title: name, date, priority };
    const groupId = action.groupId;
    if ((!groupId || batch) && host.current && card.current && editorWindow.height > 0) {
      Keyboard.dismiss();
      setShowPriorities(false);
      card.current.measureLayout(host.current, (x, y, width, height) => {
        setEditorOrigin({ x, y, width, height });
        setExpanded(true);
      });
      return;
    }
    if (batch) return;
    close(() => {
      if (groupId) router.push({ pathname: '/list/[listId]/task/[taskId]', params: { ...params, listId: groupId, taskId: 'new' } });
      else router.push({ pathname: '/today/new', params });
    });
  }
  const listPicker = batch && isTask ? <BatchListPicker id={selectedList} disabled={busy}
    select={id => { setSelectedList(id); setError(''); }} /> : null;
  const content = <View ref={host} collapsable={false} style={inline ? StyleSheet.absoluteFill : { flex: 1 }} accessibilityViewIsModal={visible}
    onLayout={isTask ? ({ nativeEvent: { layout } }) => setEditorWindow({ width: layout.width, height: layout.height }) : undefined}
    pointerEvents={visible ? 'auto' : 'none'} importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#05080D' }, backdrop]} />
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={() => expanded ? closeEditor() : close()} />
      <KeyboardAvoidingView pointerEvents={expanded ? 'none' : 'box-none'} importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'}
        behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1 }}>
        <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center',
          paddingHorizontal: dialogMargin, paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <Animated.View ref={card} collapsable={false} onLayout={inline ? () => { laidOut.current = true; startOpening(); } : undefined}
          renderToHardwareTextureAndroid={visible && animating}
          style={[{ width: '100%', maxWidth: dialogMaxWidth, maxHeight: '100%', borderRadius: 24,
          backgroundColor: paper,
          elevation: 12, shadowColor: '#000', shadowOpacity: 0.17, shadowRadius: 20, shadowOffset: { width: 0, height: 7 } }, motion]}>
          <EdgeScrollView edgeColor={paper} edgeRadius={24} showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled" bounces={false} contentContainerStyle={{ padding: dialogPadding }}>
            {batch?.header(busy)}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
            {isTask && <View style={{ width: 32, height: 32, borderRadius: 10, marginRight: 8, backgroundColor: dark ? '#253656' : '#E8F0FF', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="checkmark" size={19} color={brand} />
            </View>}
            <Text accessibilityRole="header" style={{ color: ink, fontSize: 19, fontWeight: '700', flex: 1 }}>
              {heading}
            </Text>
            {isTask && !batch && <Pressable accessibilityRole="button" accessibilityLabel={tr("取消")} hitSlop={10} disabled={busy} onPress={() => close()}><Ionicons name="close" size={22} color={muted} /></Pressable>}
            </View>
            {isTask && <Text style={{ color: muted, marginBottom: 4 }}>{nameLabel}</Text>}
            <TextInput selectTextOnFocus={renaming} editable={visible && !busy} value={name} onChangeText={setName}
              maxLength={action.kind === 'renameValue' ? action.maxLength : list ? 50 : undefined}
              placeholder={nameLabel} accessibilityLabel={nameLabel} placeholderTextColor={muted}
              returnKeyType="done" submitBehavior="submit" onSubmitEditing={() => void save()}
              style={{ color: ink, backgroundColor: field, paddingHorizontal: 13, minHeight: 46, borderWidth: 1,
                borderColor: dark ? '#415065' : '#D4DFEF', borderRadius: 12, fontSize: 16 }} />
            {isTask ? <View style={{ marginTop: 12 }}>
              {!!clock && !editorOrigin && <Text style={{ color: muted, marginBottom: 8 }}>{tr('提醒')} · {clock}</Text>}
              <View style={quickColumns}>
                <View style={quickColumn}>
                  <Text style={{ color: muted, marginBottom: 4 }}>{tr("截止日期")}</Text>
                  <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel={`${tr("截止日期")} ${date}`}
                    onPress={() => { Keyboard.dismiss(); setCalendar(true); }} style={[styles.fieldButton, { backgroundColor: field }]}>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={{ color: ink, flex: 1 }}>{date}</Text><Ionicons name="calendar-outline" size={16} color={muted} />
                  </Pressable>
                </View>
                <View style={quickColumn}>
                  <Text style={{ color: muted, marginBottom: 4 }}>{tr("优先级")}</Text>
                  <TaskPriorityDropdown priority={priority} setPriority={setPriority} disabled={busy}
                    open={showPriorities} onOpen={() => setShowPriorities(true)} onClose={() => setShowPriorities(false)}
                    fieldStyle={[styles.fieldButton, { backgroundColor: field }]}/>
                </View>
              </View>
              {listPicker}
            </View> : null}
            {!!error && <Text accessibilityLiveRegion="polite" style={{ color: dark ? '#FDA4AF' : '#B91C1C', marginTop: 8 }}>{error}</Text>}
            <ActionRow style={{ marginTop: 14 }}
              secondary={{ label: isTask ? tr('完整编辑') : tr('取消'), disabled: busy, onPress: isTask ? openDetails : () => close() }}
              primary={{ label: isTask ? tr('创建任务') : renaming ? tr('保存') : tr('创建'), disabled: !canSave, onPress: () => void save() }} />
          </EdgeScrollView>
        </Animated.View>
        </View>
      </KeyboardAvoidingView>
      {calendar && <CalendarPicker visible selectedDate={date} onSelect={value => { setDate(value); setCalendar(false); }} onClose={() => setCalendar(false)} />}
      {editorOrigin && <EditorExpansion active={expanded} origin={editorOrigin} window={editorWindow} background={dark ? '#111827' : '#EEF3FC'}>
        <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: dark ? '#111827' : '#EEF3FC' }}>
          <TaskEditor id="new" creationInput={creationInput} initialReminder={reminder} backLabel={batch ? tr("返回") : tr("返回今日")} onBack={closeEditor}
            batchCreation={batch ? { listPicker, busy, error, onSubmit: () => void save() } : undefined}
            onCreated={task => {
              if (action.kind === 'createTask') action.onCreated?.(task);
              setExpanded(false);
              close();
            }} draft={{ title: name, date, priority, change: values => {
              if (values.title !== undefined) setName(values.title);
              if (values.date !== undefined) setDate(values.date);
              if (values.priority !== undefined) setPriority(values.priority);
            } }} />
        </View>
      </EditorExpansion>}
    </View>;
  if (inline) return content;
  return <Modal transparent hardwareAccelerated animationType="none" statusBarTranslucent navigationBarTranslucent
    onRequestClose={() => expanded ? closeEditor() : close()} onShow={startOpening}><MenuHost>{content}</MenuHost></Modal>;
}
const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: columnGap },
  stacked: { gap: columnGap },
  column: { flex: 1, minWidth: 0 },
  fieldButton: { minHeight: 44, flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 8, borderRadius: 10 },
});
