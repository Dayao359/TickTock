import { useTranslation } from '@/shared/i18n';
import { workspaceGeneration } from '@/features/local/context';
import { assertScheduleSupported } from '../api/workCalendar';
import TaskScheduleDialog, { scheduleText, type Schedule } from '../components/TaskScheduleDialog';
import type { TaskCreateDetails } from '@/state/workspace/types';
import { nextDueDate, shiftReminder } from '@/shared/lib/taskSchedule';
import TaskPriorityDropdown from '../components/TaskPriorityDropdown';
import SettingsDropdown from '@/features/settings/components/SettingsDropdown';
import { MenuHost } from '@/shared/components/ui/AnchoredMenu';
import WorkspaceImage from '@/features/local/WorkspaceImage';
import TaskFocusDetails from '@/features/focus/components/TaskFocusDetails';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { useState, useEffect, useCallback, useMemo, useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  Platform,
  Keyboard,
  BackHandler,
  type FocusEvent,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useUIStore } from '@/state/ui/useUIStore';
import CalendarPicker from '@/shared/components/ui/CalendarPicker';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { pickImage, pickImageFromCamera, uploadImage } from '@/shared/lib/imagePicker';
import { showToast } from '@/shared/components/ui/Toast';
import KeyboardSafeScrollView from '@/shared/components/ui/KeyboardSafeScrollView';
import type { Priority, Task } from '@/shared/types';
import { getTodayStr } from '@/shared/lib/taskUtils';
import {
  getTaskQuadrantKey,
  getVisibleTaskTags,
  quadrantKeyForPriority,
  QUADRANT_TO_PRIORITY,
  withQuadrantTag,
} from '@/shared/lib/matrixUtils';

export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EmbeddedTaskEditor id={id} />;
}

type TaskDraft = { title: string; date: string; priority: Priority };
function taskSchedule(task?: Task): Schedule {
  return {
    repeat: task?.repeat ?? 'none', repeatDays: task?.repeatDays ?? 0, repeatAnchor: task?.repeatAnchor ?? null,
    repeatMonth: task?.repeatMonth ?? null, restPolicy: task?.restPolicy ?? 'none', legalWorkday: !!task?.legalWorkday,
    repeatInterval: task?.repeatInterval ?? 7, repeatUnit: task?.repeatUnit ?? 'day',
    scheduleZone: task?.scheduleZone ?? null, reminder: task?.reminder ?? '',
  };
}

function followingDates(start: string, value: Schedule) {
  const result: string[] = [];
  if (value.repeat === 'none' || value.repeat === 'completion') return result;
  let after = start;
  for (let i = 0; i < 3; i++) {
    const next = nextDueDate(start, value.repeat, after, value.repeatDays, value.repeatAnchor || Number(start.slice(8)), value);
    if (!next) break;
    result.push(next);
    after = next;
  }
  return result;
}
export type TaskCreationInput = () => {
  groupId: string | null;
  details: TaskCreateDetails;
} | null;

interface EditorProps {
  id: string;
  onBack: () => void;
  backLabel?: string;
  initialPriority?: Priority;
  initialGroupId?: string;
  initialTitle?: string;
  initialDate?: string;
  initialReminder?: string;
  draft?: TaskDraft & { change: (values: Partial<TaskDraft>) => void };
  creationInput?: Ref<TaskCreationInput>;
  // Keep the same list selection and submission lock when the quick form expands.
  batchCreation?: { listPicker: ReactNode; busy: boolean; error: string; onSubmit: () => void };
  onCreated?: (task: Task) => void;
}

export function EmbeddedTaskEditor(props: Omit<EditorProps, 'onBack'>) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isDark = useUIStore((s) => s.isDark);
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: isDark ? '#111827' : '#EEF3FC' }}>
      <TaskEditor key={props.id} {...props} onBack={router.back} />
    </View>
  );
}

export function TaskEditor({ id, onBack, ...options }: EditorProps) {
  const tr = useTranslation();
  const isDark = useUIStore(s => s.isDark);
  const isNew = id === 'new';
  const task = useWorkspaceStore((s) => (isNew ? undefined : s.tasks.find((t) => t.id === id)));
  if (!isNew && !task) {
    return (
      <View className="flex-1 items-center justify-center" style={{ backgroundColor: isDark ? '#111827' : '#FFFFFF' }}>
        <Ionicons name="alert-circle-outline" size={48} color="#D1D5DB" />
        <Text className="mt-4 text-gray-500">{tr("任务不存在或已被删除")}</Text>
        <Pressable className="mt-4" onPress={onBack}>
          <Text className="text-blue-500">{tr("返回")}</Text>
        </Pressable>
      </View>
    );
  }
  return <EditorForm key={id} task={task} onBack={onBack} {...options} />;
}

function EditorForm({ task, onBack, backLabel, initialPriority, initialGroupId, initialTitle, initialDate, initialReminder, draft, creationInput, batchCreation, onCreated }: Omit<EditorProps, 'id'> & { task?: Task }) {
  const tr = useTranslation();
  const isNew = !task;
  const isDark = useUIStore(s => s.isDark);
  const paper = isDark ? '#1F2937' : '#FFFFFF';
  const page = isDark ? '#111827' : '#EEF3FC';
  const line = isDark ? '#374151' : '#D8E1F0';
  const ink = isDark ? '#E5E7EB' : '#18212F';
  const accent = isDark ? '#93B4FF' : '#2563EB';
  const section = { backgroundColor: paper, borderColor: line, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 12 };
  const labelClass = isDark ? 'text-gray-300' : 'text-gray-600';
  const inputClass = isDark ? 'bg-gray-700 text-gray-100' : 'bg-gray-50 text-gray-700';

  const groups = useWorkspaceStore((s) => s.groups);
  const defaultName = useWorkspaceStore(s => s.defaultListName) ?? tr('默认清单');
  const { addTask, updateTask, softDeleteTask, addSubtask, toggleSubtask, deleteSubtask } = useWorkspaceStore.getState();
  const taskId = task?.id;

  const [storedTitle, setStoredTitle] = useState(task?.title ?? initialTitle ?? '');
  const [content, setContent] = useState(task?.content ?? '');
  const [storedPriority, setStoredPriority] = useState<Priority>(() =>
    task ? QUADRANT_TO_PRIORITY[getTaskQuadrantKey(task)] : (initialPriority ?? 'none'),
  );
  const [storedDate, setStoredDate] = useState(() => task ? task.date : initialDate || getTodayStr());
  const title = draft?.title ?? storedTitle;
  const date = draft?.date ?? storedDate;
  const priority = draft?.priority ?? storedPriority;
  const [priorityOpen, setPriorityOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [pendingDate, setPendingDate] = useState<string | null>(null);
  const [scheduleDraft, setScheduleDraft] = useState<Schedule & { date: string }>(() => ({
    date, ...taskSchedule(task), ...(!task && initialReminder ? { reminder: initialReminder } : {}),
  }));
  const schedule = useMemo<Schedule>(() => {
    const { date: original, ...value } = scheduleDraft;
    if (original === date) return value;
    const reminder = original && date ? shiftReminder(value.reminder, original, date, value.scheduleZone) : value.reminder;
    return { ...value, repeatAnchor: null, repeatMonth: null, reminder: reminder ?? '' };
  }, [scheduleDraft, date]);
  const setTitle = (value: string) => draft ? draft.change({ title: value }) : setStoredTitle(value);
  const setDate = (value: string) => draft ? draft.change({ date: value }) : setStoredDate(value);
  const setPriority = (value: Priority) => draft ? draft.change({ priority: value }) : setStoredPriority(value);
  const [tags, setTags] = useState(() => getVisibleTaskTags(task?.tags));
  const [tagInput, setTagInput] = useState('');
  const [showTags, setShowTags] = useState(false);
  const [groupId, setGroupId] = useState<string | null>(task ? task.groupId ?? null : initialGroupId ?? null);
  const [groupOpen, setGroupOpen] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [submittingEditor, setSaving] = useState(false);
  const saving = submittingEditor || !!batchCreation?.busy;
  const submitting = useRef(false);
  useEffect(() => {
    if (!saving) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, [saving]);
  const [autoSaving, setAutoSaving] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fields = useMemo(() => ({ title: title.trim(), content, priority, date, tags, groupId, schedule }),
    [title, content, priority, date, tags, groupId, schedule]);
  const [editorEpoch] = useState(() => workspaceGeneration);
  const persisted = useRef(fields);
  const previousTask = useRef(task);
  const pendingSave = useRef<(() => Promise<boolean>) | null>(null);
  const saveQueue = useRef(Promise.resolve(true));
  const mounted = useRef(true);
  const flush = useCallback(() => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const save = pendingSave.current;
    pendingSave.current = null;
    if (save) saveQueue.current = saveQueue.current.then(save, save);
    return saveQueue.current;
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; flush(); };
  }, [flush]);
  const scrollRef = useRef<ScrollView | null>(null);

  // Subtask state
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  // Attachment state
  type AttachmentEdit = { action: 'add' | 'remove'; url: string };
  const [draftAttachments, setDraftAttachments] = useState<string[]>([]);
  const attachments = task?.attachments ?? draftAttachments;
  const [retryEdit, setRetryEdit] = useState<AttachmentEdit | null>(null);
  const editingImage = useRef(false);
  const [uploading, setUploading] = useState(false);

  const scrollFocusedInputIntoView = useCallback((event: FocusEvent) => {
    const target = event.nativeEvent.target;
    if (!target) return;
    setTimeout(() => {
      const responder = scrollRef.current?.getScrollResponder();
      responder?.scrollResponderScrollNativeHandleToKeyboard?.(target, 12, true);
    }, 80);
  }, []);

  // Auto-save for existing tasks (debounced)
  useEffect(() => {
    if (!taskId || !fields.title || fields === persisted.current || JSON.stringify(fields) === JSON.stringify(persisted.current)) return;
    let current = true;
    const save = async () => {
      if (workspaceGeneration !== editorEpoch || !useWorkspaceStore.getState().tasks.some(t => t.id === taskId)) return false;
      // Compare when this write reaches the queue, so fast edits and retries use the last confirmed values.
      const before = persisted.current;
      const updates: Partial<Task> = {};
      if (fields.title !== before.title) updates.title = fields.title;
      if (fields.content !== before.content) updates.content = fields.content;
      if (fields.date !== before.date) updates.date = fields.date;
      if (fields.groupId !== before.groupId) updates.groupId = fields.groupId;
      if (fields.priority !== before.priority) updates.priority = fields.priority;
      if (updates.priority || JSON.stringify(fields.tags) !== JSON.stringify(before.tags)) {
        updates.tags = withQuadrantTag(fields.tags, quadrantKeyForPriority(fields.priority));
      }
      if (JSON.stringify(fields.schedule) !== JSON.stringify(before.schedule)) Object.assign(updates, fields.schedule);
      if (fields.schedule.reminder !== before.schedule.reminder) updates.reminderFired = false;
      if (!Object.keys(updates).length) return true;
      if (mounted.current) setAutoSaving(true);
      try {
        const saved = await updateTask(taskId, updates);
        if (!saved) throw Error(tr("自动保存失败"));
        persisted.current = fields;
        return true;
      } catch {
        if (current && mounted.current) pendingSave.current = save;
        showToast(tr("自动保存失败"), 'error');
        return false;
      } finally {
        if (mounted.current) setAutoSaving(false);
      }
    };
    pendingSave.current = save;
    saveTimerRef.current = setTimeout(flush, 500);
    return () => {
      current = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (pendingSave.current === save) pendingSave.current = null;
    };
  }, [tr, fields, taskId, updateTask, flush, editorEpoch]);

  // Adopt a remote version in place only after the current draft has settled.
  // Establish its baseline before updating the inputs so this never creates a write.
  useEffect(() => {
    if (!task || previousTask.current === task || draft || autoSaving || saving || scheduleOpen || showDatePicker) return;
    if (pendingSave.current || JSON.stringify(fields) !== JSON.stringify(persisted.current)) return;
    previousTask.current = task;
    const next = {
      title: task.title.trim(), content: task.content,
      priority: QUADRANT_TO_PRIORITY[getTaskQuadrantKey(task)],
      date: task.date, tags: getVisibleTaskTags(task.tags), groupId: task.groupId ?? null,
      schedule: taskSchedule(task),
    };
    if (JSON.stringify(fields) === JSON.stringify(next)) return;
    persisted.current = next;
    setStoredTitle(next.title);
    setContent(next.content);
    setStoredPriority(next.priority);
    setStoredDate(next.date);
    setTags(next.tags);
    setGroupId(next.groupId);
    setScheduleDraft({ date: next.date, ...next.schedule });
  }, [task, draft, autoSaving, saving, scheduleOpen, showDatePicker, fields]);

  const getCreationInput = useCallback<TaskCreationInput>(() => {
    if (submitting.current || editingImage.current) return null;
    return { groupId, details: { content, priority, date, ...schedule, attachments, tags: withQuadrantTag(tags, quadrantKeyForPriority(priority)) } };
  }, [groupId, content, priority, date, schedule, attachments, tags]);
  useImperativeHandle(creationInput, () => getCreationInput, [getCreationInput]);

  const handleSave = useCallback(async () => {
    if (submitting.current || editingImage.current) return;
    if (!title.trim()) {
      showDialog(tr("提示"), tr("请输入任务标题"));
      return;
    }
    const input = getCreationInput();
    if (!input) return;
    submitting.current = true;
    setSaving(true);
    try {
      if (taskId) {
        if (await flush() && mounted.current) {
          Keyboard.dismiss();
          onBack();
        }
        return;
      }
      try {
        await assertScheduleSupported(input.details);
      } catch (error) {
        showDialog(tr('提示'), error instanceof Error ? error.message : tr('创建失败，请重试'));
        return;
      }
      if (!mounted.current || workspaceGeneration !== editorEpoch) return;
      const newTask = await addTask(title.trim(), input.groupId, input.details);
      if (!mounted.current) return;
      if (newTask) {
        Keyboard.dismiss();
        if (onCreated) onCreated(newTask);
        else onBack();
      } else showToast(tr("创建失败，请重试"), 'error');
    } finally {
      submitting.current = false;
      if (mounted.current) setSaving(false);
    }
  }, [tr, title, taskId, getCreationInput, addTask, onBack, onCreated, flush, editorEpoch]);

  const handleDelete = useCallback(() => {
    if (!task) return;
    showDialog(tr("删除任务"), tr("确定要删除「{0}」吗？", task.title), [
      { text: tr("取消"), style: 'cancel' },
      {
        text: tr("删除"),
        style: 'destructive',
        onPress: async () => {
          await softDeleteTask(task.id);
          onBack();
        },
      },
    ]);
  }, [tr, onBack, softDeleteTask, task]);

  const handleAddSubtask = useCallback(async () => {
    if (!task || !newSubtaskTitle.trim()) return;
    await addSubtask(task.id, newSubtaskTitle.trim());
    setNewSubtaskTitle('');
  }, [addSubtask, task, newSubtaskTitle]);

  const handleDateSelect = (selectedDate: string) => {
    setShowDatePicker(false);
    if (selectedDate !== date && schedule.repeat !== 'completion' &&
        (schedule.legalWorkday || (schedule.restPolicy && schedule.restPolicy !== 'none'))) {
      setPendingDate(selectedDate);
      setScheduleOpen(true);
    } else setDate(selectedDate);
  };
  const closeSchedule = () => { setScheduleOpen(false); setPendingDate(null); };

  const handleAddTag = () => {
    const tag = tagInput.trim();
    if (tag && !tags.includes(tag)) {
      setTags([...tags, tag]);
    }
    setTagInput('');
  };

  const handleRemoveTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag));
  };

  async function editAttachment(source: 'camera' | 'library' | AttachmentEdit) {
    if (editingImage.current || submitting.current) return;
    editingImage.current = true;
    setUploading(true);
    const generation = workspaceGeneration;
    const active = () => mounted.current && workspaceGeneration === generation;
    let edit: AttachmentEdit | undefined;
    try {
      if (typeof source === 'string') {
        const asset = source === 'camera' ? await pickImageFromCamera() : await pickImage();
        if (!asset || !active()) return;
        const result = await uploadImage(asset);
        if (!active()) return;
        if (!result.success || !result.url) throw Error(result.message || tr("图片保存失败，请重试"));
        edit = { action: 'add', url: result.url };
      } else {
        edit = source;
      }

      const current = taskId ? useWorkspaceStore.getState().tasks.find((t) => t.id === taskId) : undefined;
      if (taskId && !current) throw Error(tr("任务已删除"));
      const before = current?.attachments ?? draftAttachments;
      const { url, action } = edit;
      const next = action === 'remove' ? before.filter((v) => v !== url) : [...new Set([...before, url])];
      if (taskId) {
        if (!(await updateTask(taskId, { attachments: next }))) throw Error(tr("任务附件未保存"));
      } else {
        setDraftAttachments(next);
      }
      if (!active()) return;
      setRetryEdit(null);
      showToast(action === 'remove' ? tr("附件已移除") : taskId ? tr("图片已保存到任务") : tr("图片已加入草稿"), 'success');
    } catch (error) {
      if (active()) {
        if (edit) setRetryEdit(edit);
        showToast(error instanceof Error ? error.message : tr("图片保存失败，请重试"), 'error');
      }
    } finally {
      editingImage.current = false;
      if (active()) setUploading(false);
    }
  }

  return (
    <MenuHost>
      <View className="flex-row items-center justify-between px-3 border-b" style={{ minHeight: 52, backgroundColor: page, borderColor: line }}>
        <Pressable accessibilityRole="button" accessibilityLabel={backLabel ?? tr("返回")} disabled={saving} onPress={onBack} className="w-11 h-11 items-center justify-center">
          <Ionicons name="chevron-back" size={24} color={ink} />
        </Pressable>
        <Text accessibilityRole="header" style={{ color: ink, fontWeight: '700', fontSize: 18 }}>
          {autoSaving ? tr("保存中...") : tr("任务详情")}
        </Text>
        {task ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr("删除当前任务")} disabled={saving} onPress={handleDelete} className="w-11 h-11 items-center justify-center">
            <Ionicons name="trash-outline" size={22} color="#EF4444" />
          </Pressable>
        ) : <View style={{ width: 44 }} />}
      </View>
      <KeyboardSafeScrollView
        style={{ backgroundColor: page }}
        contentContainerStyle={{ padding: 16 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
        extraBottomPadding={8}
        scrollRef={scrollRef}
      >
        <View style={section}>
          <Text className={`text-sm font-medium ${labelClass}`}>{tr("任务名称")}</Text>
          <TextInput
            className={`text-xl font-bold pb-2 mb-4 ${isDark ? 'text-gray-100' : 'text-gray-800'}`}
            underlineColorAndroid="transparent"
            value={title}
            onChangeText={setTitle}
            placeholder={tr("任务标题")}
            accessibilityLabel={tr("任务名称")}
            placeholderTextColor="#9CA3AF"
          />

          <TaskPriorityDropdown priority={priority} setPriority={setPriority}
            open={priorityOpen} onOpen={() => setPriorityOpen(true)} onClose={() => setPriorityOpen(false)}/>
        </View>

        <View style={section}>
          <Text style={{color:ink,fontWeight:'700',marginTop:8}}>{tr('时间安排')}</Text>
          <Pressable accessibilityRole="button" onPress={() => setShowDatePicker(true)} style={{minHeight:48,flexDirection:'row',alignItems:'center',gap:8}}>
            <Ionicons name="calendar-outline" size={20} color={accent}/><Text style={{color:ink,flex:1}}>{tr('截止日期')}</Text><Text style={{color:accent}}>{date || tr('选择日期')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setScheduleOpen(true)} style={{minHeight:48,flexDirection:'row',alignItems:'center',gap:8}}>
            <Ionicons name="repeat-outline" size={20} color={accent}/><Text style={{color:ink,flex:1}}>{tr('重复与提醒')}</Text>
            <Text style={{color:accent,flexShrink:1,maxWidth:'55%',textAlign:'right'}}>{scheduleText(schedule,date,tr)}</Text>
            <Ionicons name="chevron-forward" size={16} color={ink}/>
          </Pressable>
          {scheduleOpen && <TaskScheduleDialog draft={isNew} dateEdited={!!pendingDate} date={pendingDate ?? date} title={title.trim()} close={closeSchedule}
            completedAt={task?.completed ? task.completedAt : null}
            value={pendingDate ? {...schedule, repeatAnchor:null, repeatMonth:null, reminder:shiftReminder(schedule.reminder,date,pendingDate,schedule.scheduleZone) ?? ''} : schedule}
            save={(value,due)=>{setDate(due);setScheduleDraft({...value,date:due});closeSchedule();}}/>}
          {showDatePicker && <CalendarPicker
            visible
            selectedDate={date}
            markedDates={followingDates(date,schedule)}
            onSelect={handleDateSelect}
            onClose={() => setShowDatePicker(false)}
          />}

        </View>

        <View style={section}>
          <Text className={`text-sm font-medium mb-2 ${labelClass}`}>{tr("任务描述")}</Text>
          <TextInput
            className={`rounded-2xl px-3 py-2.5 ${inputClass}`}
            value={content}
            onChangeText={setContent}
            placeholder={tr("添加描述...")}
            placeholderTextColor="#9CA3AF"
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            style={{ minHeight: 78 }}
          />
        </View>

        <View style={section}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showTags }}
            onPress={() => { if (showTags) Keyboard.dismiss(); setShowTags(value => !value); }}
            style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="pricetag-outline" size={20} color={ink} />
            <Text style={{ color: ink, flex: 1 }}>{tr("标签")}</Text>
            <Text numberOfLines={1} style={{ color: accent, maxWidth: '52%' }}>{tags.length ? tags.join('、') : tr("添加标签")}</Text>
            <Ionicons name={showTags ? 'chevron-up' : 'chevron-forward'} size={16} color={ink} />
          </Pressable>
          {showTags && <>
          <View className="flex-row flex-wrap gap-2 mb-2">
            {tags.map((tag) => (
              <View key={tag} className="flex-row items-center bg-blue-50 px-2.5 py-1 rounded-full">
                <Text className="text-blue-600 text-sm">{tag}</Text>
                <Pressable onPress={() => handleRemoveTag(tag)} className="ml-1">
                  <Ionicons name="close-circle" size={16} color="#3B82F6" />
                </Pressable>
              </View>
            ))}
          </View>
          <View className="flex-row items-center gap-2 mb-4">
            <TextInput
              className={`flex-1 rounded-2xl px-3 py-2 ${inputClass}`}
              value={tagInput}
              onChangeText={setTagInput}
              placeholder={tr("添加标签...")}
              placeholderTextColor="#9CA3AF"
              onSubmitEditing={handleAddTag}
              onFocus={scrollFocusedInputIntoView}
              returnKeyType="done"
            />
            <Pressable onPress={handleAddTag} className="bg-blue-500 px-3 py-2 rounded-2xl">
              <Ionicons name="add" size={20} color="#fff" />
            </Pressable>
          </View>
          </>}

          {/* Attachments */}
          <Pressable accessibilityRole="button" disabled={uploading || saving || !!retryEdit}
            onPress={() => showDialog(tr("附件"), undefined, [
              { text: tr("选择图片"), onPress: () => void editAttachment('library') },
              { text: tr("拍照"), onPress: () => void editAttachment('camera') },
              { text: tr("取消"), style: 'cancel' },
            ])}
            style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderColor: line }}>
            <Ionicons name="attach-outline" size={22} color={ink} />
            <Text style={{ color: ink, flex: 1 }}>{tr("附件")}</Text>
            <Text style={{ color: accent }}>{uploading ? tr("上传中...") : tr("添加图片")}</Text>
            <Ionicons name="chevron-forward" size={16} color={ink} />
          </Pressable>
          {attachments.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-2">
              {attachments.map((url, i) => (
                <View key={i} className="mr-2 relative">
                  <WorkspaceImage
                    uri={url}
                    className="w-20 h-20 rounded-2xl"
                    resizeMode="cover"
                  />
                  <Pressable
                    className="absolute -top-1 -right-1 bg-red-500 rounded-full w-5 h-5 items-center justify-center"
                    accessibilityLabel={tr("移除附件")} disabled={uploading || saving || !!retryEdit}
                    onPress={() => void editAttachment({ action: 'remove', url })}
                  >
                    <Ionicons name="close" size={12} color="#fff" />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
          {retryEdit && (
            <View className="flex-row items-center gap-4 mt-2">
              <Pressable accessibilityRole="button" disabled={uploading} onPress={() => void editAttachment(retryEdit)}>
                <Text className="text-blue-600">{tr("重试保存附件")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" disabled={uploading} onPress={() => setRetryEdit(null)}>
                <Text className="text-gray-500">{tr("取消")}</Text>
              </Pressable>
            </View>
          )}

          {batchCreation ? batchCreation.listPicker : <SettingsDropdown title={tr("分组")} edgeAligned
            value={groups.find(group => group.id === groupId)?.label ?? defaultName}
            open={groupOpen} onOpen={() => setGroupOpen(true)} onClose={() => setGroupOpen(false)}
            options={[
              { key: 'ungrouped', label: defaultName, icon: 'folder-open-outline', checked: !groupId, onSelect: () => setGroupId(null) },
              ...groups.map(group => ({
                key: group.id, label: group.label, icon: 'folder-outline' as const,
                checked: groupId === group.id, onSelect: () => setGroupId(group.id),
              })),
            ]}
          />}
        </View>
        {task && !task.deleted && <View style={section}>
          <TaskFocusDetails key={task.id} taskId={task.id} completed={task.completed} />
        </View>}
        {task && (
          <View style={section}>
              <Text className={`text-sm font-medium mb-2 ${labelClass}`}>
                {tr("子任务 (")}{task?.subtasks?.length || 0})
              </Text>
              {task?.subtasks?.map((sub) => (
                <View
                  key={sub.id}
                  className={`flex-row items-center rounded-2xl px-3 py-2.5 mb-2 ${inputClass}`}
                >
                  <Pressable onPress={() => toggleSubtask(task.id, sub.id)}>
                    <Ionicons
                      name={sub.completed ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={sub.completed ? '#10B981' : '#9CA3AF'}
                    />
                  </Pressable>
                  <Text
                    className={`flex-1 ml-2 ${
                      sub.completed ? 'text-gray-400 line-through' : labelClass
                    }`}
                  >
                    {sub.title}
                  </Text>
                  <Pressable onPress={() => deleteSubtask(task.id, sub.id)}>
                    <Ionicons name="close-circle" size={20} color="#EF4444" />
                  </Pressable>
                </View>
              ))}
              <View className="flex-row items-center gap-2 mb-4">
                <TextInput
                  className={`flex-1 rounded-2xl px-3 py-2 ${inputClass}`}
                  value={newSubtaskTitle}
                  onChangeText={setNewSubtaskTitle}
                  placeholder={tr("添加子任务...")}
                  placeholderTextColor="#9CA3AF"
                  onSubmitEditing={handleAddSubtask}
                  onFocus={scrollFocusedInputIntoView}
                  returnKeyType="done"
                />
                <Pressable
                  onPress={handleAddSubtask}
                  className="bg-green-500 px-3 py-2 rounded-2xl"
                >
                  <Ionicons name="add" size={20} color="#fff" />
                </Pressable>
              </View>
          </View>
        )}
      </KeyboardSafeScrollView>
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: page, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8 }}>
        {!!batchCreation?.error && <Text accessibilityLiveRegion="polite" style={{ color: isDark ? '#FDA4AF' : '#B91C1C', marginBottom: 8 }}>{batchCreation.error}</Text>}
        <Pressable accessibilityRole="button" accessibilityLabel={isNew ? tr("创建任务") : tr("保存")}
          disabled={saving || uploading || !title.trim()} onPress={batchCreation?.onSubmit ?? handleSave}
          style={{ minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#2563EB', opacity: title.trim() && !saving && !uploading ? 1 : 0.5 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: '#FFFFFF' }}>{saving ? tr("保存中…") : isNew ? tr("创建") : tr("保存")}</Text>
        </Pressable>
      </SafeAreaView>
    </MenuHost>
  );
}
