import { useLayoutEffect, useMemo, useState } from 'react';
import { RefreshControl, Text, View } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTaskControls } from '@/features/tasks/components/TaskControls';
import TaskCard from '@/features/tasks/components/TaskCard';
import TaskSearch from '@/features/tasks/components/TaskSearch';
import { listIdFor, matchesTask } from '@/features/tasks/taskViews';
import { useTranslation } from '@/shared/i18n';
import { useScrollMemory } from '@/shared/lib/workspaceResume';
import type { Task, TaskGroup } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';

type TrashSectionProps = {
  active: boolean;
  deleted: Task[];
  lists: ReadonlyMap<string, TaskGroup>;
  bottom: number;
  refreshing: boolean;
  onRefresh: () => void;
  onSwipeBackChange?: (back?: () => void) => void;
};

export default function TrashSection({ active, deleted, lists, bottom, refreshing, onRefresh, onSwipeBackChange }: TrashSectionProps) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const loading = useWorkspaceStore(s => s.loading);
  const [search, setSearch] = useState('');
  const scroll = useScrollMemory('tasks-trash');
  const query = search.trim().toLowerCase();
  const rows = useMemo(() => query ? deleted.filter(t => matchesTask(t, query)) : deleted, [deleted, query]);
  const controls = useTaskControls({ active, rows, trash: true });
  const { swipeBack } = controls;
  useLayoutEffect(() => {
    onSwipeBackChange?.(swipeBack);
    return () => onSwipeBackChange?.(undefined);
  }, [onSwipeBackChange, swipeBack]);

  return (
    <>
      <View style={{ flex: 1, paddingBottom: bottom }}>
        <TaskSearch leading={controls.selectAll} active={active} accessibilityLabel={tr('搜索回收站中的任务')}
          value={search} onChangeText={setSearch} />
        <EdgeScrollView edgeColor={dark ? '#111827' : '#F9FAFB'} {...scroll} nestedScrollEnabled keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 6 }}>
          {rows.map(task => (
            <TaskCard key={task.id} task={task} list={lists.get(listIdFor(task))} {...controls.card(task)} />
          ))}
          {!rows.length && !loading && (
            <View className="items-center justify-center py-24">
              <Ionicons name="trash-outline" size={48} color="#9CA3AF" />
              <Text className="text-gray-400 text-sm mt-3">{query ? tr('没有匹配的任务') : tr('回收站为空')}</Text>
            </View>
          )}
        </EdgeScrollView>
      </View>
      {controls.overlay}
    </>
  );
}
