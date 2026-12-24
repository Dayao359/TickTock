import { useTranslation } from '@/shared/i18n';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Keyboard, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { TaskGroup } from '@/shared/types';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { useUIStore } from '@/state/ui/useUIStore';
import { useScrollMemory } from '@/shared/lib/workspaceResume';
import Transition from 'react-native-screen-transitions';
import { useFocusEffect, useRouter } from 'expo-router';
import { taskBoundary } from '../listMotion';
import { listIdFor } from '../taskViews';
import { taskAddButtonPosition } from '../taskLayout';
import TaskCard from './TaskCard';
import TaskInputDialog, { type TaskInput } from './TaskInputDialog';

interface Props {
  group: TaskGroup;
  active: boolean;
  onBack: () => void;
  onBlockChange: (blocked: boolean) => void;
}

export default function TaskListDetail({ group, active, onBack, onBlockChange }: Props) {
  const tr = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const fabPosition = taskAddButtonPosition(insets.bottom);
  const isDark = useUIStore((s) => s.isDark);
  const background = isDark ? '#111827' : '#F9FAFB';
  const foreground = isDark ? '#E5E7EB' : '#1F2937';
  const tasks = useWorkspaceStore((s) => s.tasks).filter(
    (t) => !t.deleted && listIdFor(t) === group.id,
  );
  const completedCount = tasks.filter(task => task.completed).length;
  const percent = tasks.length ? 100 * completedCount / tasks.length : 0;
  const { toggleComplete, setTasksTrashed } = useWorkspaceStore.getState();
  const [taskInput, setTaskInput] = useState<TaskInput | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [undoIds, setUndoIds] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const scroll = useScrollMemory('list-' + group.id);
  const blocked = busy || choosing || !!taskInput;
  useLayoutEffect(() => {
    onBlockChange(blocked);
    return () => onBlockChange(false);
  }, [blocked, onBlockChange]);
  const validSelected = tasks.filter((t) => selection.includes(t.id)).map((t) => t.id);
  const dismissControls = useCallback(() => {
    if (busyRef.current) return true;
    if (choosing) {
      setChoosing(false);
      setSelection([]);
    } else return false;
    return true;
  }, [choosing]);

  useFocusEffect(
    useCallback(() => {
      if (!active || !blocked) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', dismissControls);
      return () => subscription.remove();
    }, [active, blocked, dismissControls]),
  );

  function back() {
    if (!dismissControls()) onBack();
  }

  function openEditor(id: string) {
    Keyboard.dismiss();
    router.push({
      pathname: '/list/[listId]/task/[taskId]',
      params: { listId: group.id, taskId: id },
    });
  }

  function choose(id: string) {
    if (!busyRef.current)
      setSelection((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      );
  }
  function lock(value: boolean) {
    busyRef.current = value;
    setBusy(value);
  }
  function startAdding() {
    setNotice('');
    setTaskInput({ kind: 'createTask', groupId: group.id });
  }
  async function trash(restore: boolean, ids = restore ? undoIds : validSelected) {
    if (!ids.length || busyRef.current) return;
    lock(true);
    try {
      const changed = await setTasksTrashed(ids, !restore);
      const failed = ids.filter((id) => !changed.includes(id));
      setUndoIds(restore ? failed : changed);
      setSelection(restore ? [] : failed);
      setChoosing(!restore && failed.length > 0);
      const action = restore ? tr("恢复") : tr("移入回收站");
      setNotice(
        failed.length
          ? tr("已{0} {1} 项，{2} 项失败，可重试", action, changed.length, failed.length)
          : tr("已{0} {1} 项", action, changed.length),
      );
    } finally {
      lock(false);
    }
  }
  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      <ScrollView
        {...scroll}
        nestedScrollEnabled
        className="flex-1 px-4"
        contentContainerStyle={{ paddingTop: 4, paddingBottom: fabPosition.bottom + 64 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.heading}>
          <Pressable accessibilityRole="button" style={styles.icon} onPress={back} disabled={busy}
            accessibilityLabel={choosing ? tr("取消多选") : tr("返回清单首页")}>
            <Ionicons name={choosing ? 'close' : 'chevron-back'} size={22} color={isDark ? '#A5BDE3' : '#50698E'} />
          </Pressable>
          <Text accessibilityRole="header" style={[styles.title, { color: isDark ? '#DCE9FF' : '#233E69' }]}>
            {group.label}
          </Text>
          <View accessible accessibilityRole="progressbar"
            accessibilityLabel={tr("{0}，共 {1} 个任务，已完成 {2} 个", group.label, tasks.length, completedCount)}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
            style={[styles.track, { backgroundColor: isDark ? '#364763' : '#D8E3F4' }]}>
            <View style={[styles.fill, { width: `${percent}%`, backgroundColor: isDark ? '#74A4FF' : '#286AF8' }]} />
          </View>
        </View>
        {tasks.length === 0 ? (
          <View className="items-center py-20">
            <Ionicons name="document-outline" size={48} color="#D1D5DB" />
            <Text className="text-gray-400 text-sm mt-3">{tr("清单为空")}</Text>
            <Pressable onPress={startAdding} className="mt-4 bg-blue-500 px-6 py-2.5 rounded-full">
              <Text className="text-white font-medium text-sm">{tr("创建第一个任务")}</Text>
            </Pressable>
          </View>
        ) : (
          <View className="gap-2">
            {tasks.map((t) => (
              <TaskCard
                key={t.id}
                task={t}
                flat
                boundaryId={choosing ? undefined : taskBoundary(t.id)}
                selected={choosing ? selection.includes(t.id) : undefined}
                onToggleComplete={choosing ? choose : toggleComplete}
                onPress={choosing ? choose : openEditor}
                allowBatch
                onAction={(action, task) => {
                  if (busyRef.current) return;
                  if (action === 'rename') setTaskInput({ kind: 'renameTask', task });
                  if (action === 'trash') void trash(false, [task.id]);
                  if (action === 'batch') {
                    Keyboard.dismiss();
                    setSelection([task.id]);
                    setChoosing(true);
                    setNotice('');
                  }
                }}
              />
            ))}
          </View>
        )}
      </ScrollView>
      {!!notice && (
        <View className="flex-row items-center justify-between px-4 py-2"
          style={{ marginBottom: choosing ? 0 : fabPosition.bottom + 60 }}>
          <Text style={{ color: foreground, flex: 1 }} accessibilityLiveRegion="polite">
            {notice}
          </Text>
          {!!undoIds.length && (
            <Pressable disabled={busy} onPress={() => void trash(true)} style={styles.action}>
              <Text className="text-base font-medium text-blue-500">{tr("撤销")}</Text>
            </Pressable>
          )}
        </View>
      )}
      {choosing ? (
        <View className="flex-row items-center justify-between px-4" style={{ marginBottom: fabPosition.bottom - 12 }}>
          <Text className="text-sm text-gray-500">{tr("已选 {0} 项", validSelected.length)}</Text>
          <Pressable
            style={styles.action}
            disabled={busy}
            onPress={() =>
              setSelection(validSelected.length === tasks.length ? [] : tasks.map((t) => t.id))
            }
          >
            <Text className="text-base font-medium text-blue-500">
              {validSelected.length === tasks.length ? tr("取消全选") : tr("全选")}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.action, { opacity: validSelected.length && !busy ? 1 : 0.45 }]}
            disabled={!validSelected.length || busy}
            onPress={() => void trash(false)}
          >
            <Text className="text-base font-medium text-red-500">{tr("删除")}</Text>
          </Pressable>
        </View>
      ) : (
        <Transition.Boundary
          id={taskBoundary('new')}
          accessibilityLabel={tr("添加清单任务")}
          onPress={startAdding}
          style={[
            fabPosition,
            {
              position: 'absolute',
              width: 56,
              height: 56,
              backgroundColor: '#3B82F6',
              borderRadius: 28,
              alignItems: 'center',
              justifyContent: 'center',
            },
          ]}
        >
          <Ionicons name="add" size={28} color="white" />
        </Transition.Boundary>
      )}
      {taskInput && <TaskInputDialog action={taskInput} onClose={() => setTaskInput(null)} />}
    </View>
  );
}
const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: 4, paddingRight: 6 },
  title: { flex: 1, minWidth: 0, fontSize: 18, lineHeight: 25, fontWeight: '500', letterSpacing: 0.25 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  track: { width: '28%', maxWidth: 96, height: 5, borderRadius: 3, marginLeft: 12, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  action: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
});
