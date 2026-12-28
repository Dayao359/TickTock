import { useTranslation } from '@/shared/i18n';
import { useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { Task, TaskGroup } from '@/shared/types';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { useUIStore } from '@/state/ui/useUIStore';
import { useScrollMemory } from '@/shared/lib/workspaceResume';
import Transition from 'react-native-screen-transitions';
import { filterTaskBoundary, taskBoundary } from '../listMotion';
import { byCompletionTime, byDueTime, listIdFor, matchesTask } from '../taskViews';
import { taskAddButtonPosition, taskMetadataHeight } from '../taskLayout';
import TaskCard from './TaskCard';
import { useOpenTaskInput } from './TaskInputDialog';
import { useTaskControls } from './TaskControls';
import TaskSearch from './TaskSearch';
import { AgendaSection, useLocalDay } from './TodayAgenda';

interface Props {
  group: TaskGroup;
  active: boolean;
  onBack: () => void;
  onBlockChange: (blocked: boolean, swipeBack?: () => void) => void;
}

export default function TaskListDetail({ group, active, onBack, onBlockChange }: Props) {
  const tr = useTranslation();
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
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const today = useLocalDay();
  const openInput = useOpenTaskInput();
  const addButton = useRef<View>(null);
  const scroll = useScrollMemory('list-' + group.id);
  const shown = query ? tasks.filter(task => matchesTask(task, query)) : tasks;
  const controls = useTaskControls({ active, rows: shown });
  const { selected, blocked, swipeBack } = controls;
  useLayoutEffect(() => {
    onBlockChange(blocked, swipeBack);
    return () => onBlockChange(false);
  }, [blocked, swipeBack, onBlockChange]);

  function startAdding(source: Pick<View, 'measureInWindow'> | null) {
    setSearch('');
    openInput({ kind: 'createTask', groupId: group.id }, source);
  }
  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      <View style={styles.heading}>
        <Pressable accessibilityRole="button" style={styles.icon} onPress={selected ? swipeBack : onBack}
          accessibilityLabel={tr(selected ? '退出多选' : '返回清单首页')}>
          <Ionicons name="chevron-back" size={22} color={isDark ? '#A5BDE3' : '#50698E'} />
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: foreground }]}>{group.label}</Text>
        {!selected && <Pressable accessibilityRole="button" style={styles.action} disabled={!shown.length} onPress={() => controls.start()}>
          <Text style={{ color: isDark ? '#90B5FF' : '#2765DB', opacity: shown.length ? 1 : 0.5 }}>{tr('多选')}</Text>
        </Pressable>}
      </View>
      <TaskSearch toolbar={controls.toolbar} active={active} accessibilityLabel={tr('搜索当前清单中的任务')}
        value={search} onChangeText={setSearch} />
      <EdgeScrollView edgeColor={background} {...scroll} nestedScrollEnabled className="flex-1 px-4"
        contentContainerStyle={{ paddingBottom: fabPosition.bottom + 64 }} keyboardShouldPersistTaps="handled">
        {!!tasks.length && !query && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 3, minHeight: 40 }}>
            <Text style={{ color: foreground, fontSize: 13 }}>{tr('清单进度')}</Text>
            <View accessible accessibilityRole="progressbar"
              accessibilityLabel={tr('{0}，共 {1} 个任务，已完成 {2} 个', group.label, tasks.length, completedCount)}
              accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
              style={[styles.track, { backgroundColor: isDark ? '#364763' : '#D8E3F4' }]}>
              <View style={[styles.fill, { width: `${percent}%`, backgroundColor: isDark ? '#74A4FF' : '#286AF8' }]} />
            </View>
            <Text style={{ color: foreground, fontSize: 13 }}>{completedCount} / {tasks.length}</Text>
          </View>
        )}
        {!shown.length && (
          <View className="items-center py-20">
            <Ionicons name="document-outline" size={48} color="#D1D5DB" />
            <Text className="text-gray-400 text-sm mt-3">{tr(query ? '没有匹配的任务' : '清单为空')}</Text>
            {!query && <Pressable onPress={e => startAdding(e.currentTarget)} className="mt-4 bg-blue-500 px-6 py-2.5 rounded-full">
              <Text className="text-white font-medium text-sm">{tr('创建第一个任务')}</Text>
            </Pressable>}
          </View>
        )}
        <ListTaskSections rows={shown} today={today} controls={controls} searching={!!query} memoryKey={group.id} />
      </EdgeScrollView>
      {controls.overlay}
      {!selected && (
        <View ref={addButton} collapsable={false} style={[fabPosition, { position: 'absolute' }]}>
        <Transition.Boundary
          id={taskBoundary('new')}
          accessibilityLabel={tr("添加清单任务")}
          onPress={() => startAdding(addButton.current)}
          style={{
              width: 56,
              height: 56,
              backgroundColor: '#3B82F6',
              borderRadius: 28,
              alignItems: 'center',
              justifyContent: 'center',
          }}
        >
          <Ionicons name="add" size={28} color="white" />
        </Transition.Boundary>
        </View>
      )}
    </View>
  );
}

export function ListTaskSections({ rows, today, controls, searching, memoryKey, sources }: {
  rows: Task[];
  today: string;
  controls: ReturnType<typeof useTaskControls>;
  searching: boolean;
  memoryKey: string;
  sources?: ReadonlyMap<string, TaskGroup>;
}) {
  const { fontScale } = useWindowDimensions();
  const metadataRowHeight = taskMetadataHeight(fontScale);
  function section(key: 'todo' | 'finished') {
    const items = rows.filter(t => t.completed === (key === 'finished'))
      .sort(key === 'finished' ? byCompletionTime : byDueTime);
    if (!items.length) return null;
    return (
      <AgendaSection section={key} rows={items} searching={searching} memoryKey={memoryKey}
        selected={controls.selected} onSelectGroup={controls.pick}>
        <View style={styles.cards}>
          {items.map(task => <TaskCard key={task.id} task={task} today={today} metadataRowHeight={metadataRowHeight}
            list={sources?.get(listIdFor(task))}
            boundaryId={controls.selected ? undefined : sources ? filterTaskBoundary('lists', task.id) : taskBoundary(task.id)}
            {...controls.card(task)} />)}
        </View>
      </AgendaSection>
    );
  }
  return <>{section('todo')}{section('finished')}</>;
}

const styles = StyleSheet.create({
  // Preserve the gutter for the shadow inside the animated section's clipping view.
  cards: { gap: 6, marginHorizontal: -8, paddingHorizontal: 8, paddingTop: 3, paddingBottom: 6 },
  heading: { flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: 4, paddingRight: 6 },
  title: { flex: 1, minWidth: 0, fontSize: 18, lineHeight: 25, fontWeight: '500', letterSpacing: 0.25 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  action: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
});
