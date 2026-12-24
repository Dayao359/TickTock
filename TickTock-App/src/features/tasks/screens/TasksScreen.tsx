import { useTranslation } from '@/shared/i18n';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  RefreshControl,
  TextInput,
  ScrollView,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { SectionPager, taskSections, useSectionPosition } from '@/shared/components/navigation/SectionPager';
import { usePathname, useRouter } from 'expo-router';
import { openTaskFocus } from '@/features/focus/taskFocus';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import Transition from 'react-native-screen-transitions';
import Animated, { clamp, useAnimatedStyle, useDerivedValue } from 'react-native-reanimated';
import { useScrollMemory, useViewState } from '@/shared/lib/workspaceResume';
import { filterTaskBoundary, taskFilterLabels, todayCreateBoundary } from '../listMotion';
import { taskAddButtonPosition } from '../taskLayout';
import FilterPill from '@/shared/components/ui/FilterPill';
import TaskCard from '@/features/tasks/components/TaskCard';
import ListCard from '../components/ListCard';
import TodayAgenda, { useLocalDay } from '../components/TodayAgenda';
import { useAgendaCompletion } from '../components/AgendaCompletion';
import { defaultListId, groupAgenda, listIdFor, pendingCount, taskLists } from '../taskViews';
import type { Task } from '@/shared/types';
import ListSlide from '../components/ListSlide';
import TaskListDetail from '../components/TaskListDetail';
import { useOpenTaskInput } from '@/features/tasks/components/TaskInputDialog';
import { useUIStore } from '@/state/ui/useUIStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type FilterId = 'lists' | keyof typeof taskFilterLabels;
const doneIndex = taskSections.indexOf('done');

export default function TasksScreen() {
  const tr = useTranslation();
  const router = useRouter();
  const path = usePathname();
  const settingsOpen = useUIStore(s => s.isSettingsOpen);
  const isDark = useUIStore((s) => s.isDark);
  const insets = useSafeAreaInsets();
  const fabPosition = taskAddButtonPosition(insets.bottom);
  const {
    tasks,
    groups,
    hydrated,
    loading,
    reloadData,
    toggleComplete,
    permanentDeleteTask,
    setTasksTrashed,
    emptyTrash,
    getTasksByFilter,
    deleteGroup,
  } = useWorkspaceStore();

  const initialFilter = useUIStore((s) => s.initialTaskFilter);
  const selection = useViewState((s) => s.filter);
  const activeFilter = selection ?? initialFilter ?? 'today';
  const listId = useViewState(s => s.listId);
  const defaultName = useWorkspaceStore(s => s.defaultListName) ?? tr('默认清单');
  const lists = useMemo(() => taskLists(groups, defaultName), [groups, defaultName]);
  const group = lists.find(item => item.id === listId);
  const [detailBlocked, setDetailBlocked] = useState(false);
  const closeList = useCallback(() => useViewState.setState({ listId: undefined }), []);
  useEffect(() => {
    if (hydrated && listId && !group) closeList();
  }, [hydrated, listId, group, closeList]);
  const listVisible = path === '/tasks' && activeFilter === 'lists';
  const { width, fontScale } = useWindowDimensions();
  // Reserve one text line plus the priority badge's vertical padding.
  const metadataRowHeight = Math.ceil(16 * fontScale + 4);
  const progress = useSectionPosition('tasks');
  const canCreate = activeFilter === 'today' || (activeFilter === 'lists' && !group);
  // The button stays full size across Lists and Today, then shrinks on the way to Done.
  const insideList = !!group;
  const addVisibility = useDerivedValue(() => {
    const visibility = clamp(doneIndex - progress.value, 0, 1);
    return insideList ? Math.min(visibility, clamp(progress.value, 0, 1)) : visibility;
  });
  const addButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: addVisibility.value }],
    opacity: clamp(addVisibility.value * 12, 0, 1),
    pointerEvents: canCreate && addVisibility.value >= 0.99 ? 'auto' : 'none',
  }));
  const plusStyle = useAnimatedStyle(() => ({
    opacity: clamp((addVisibility.value - 0.25) / 0.65, 0, 1),
  }));
  const [searchQuery, setSearchQuery] = useState('');
  const openTaskInput = useOpenTaskInput();
  const addButton = useRef<View>(null);
  // --- Derived data ---

  const today = useLocalDay();
  const listScroll = useScrollMemory('tasks-lists');
  const todayScroll = useScrollMemory('tasks-today');
  const doneScroll = useScrollMemory('tasks-done');
  const trashScroll = useScrollMemory('tasks-trash');
  const [revealId, setRevealId] = useState<string>();
  const { leaving, complete, release } = useAgendaCompletion();
  const agenda = useMemo(() => groupAgenda(tasks, today, leaving), [tasks, today, leaving]);
  const todayCount = pendingCount(agenda.overdue) + pendingCount(agenda.today);
  const doneTasks = getTasksByFilter('done');
  const trashTasks = getTasksByFilter('trash');

  const filterTabs = useMemo(
    () => [
      { id: 'lists', label: tr("清单"), count: lists.length },
      { id: 'today', label: tr(taskFilterLabels.today), count: todayCount },
      { id: 'done', label: tr(taskFilterLabels.done), count: doneTasks.length },
      { id: 'trash', label: tr(taskFilterLabels.trash), count: trashTasks.length },
    ],
    [tr, lists.length, todayCount, doneTasks.length, trashTasks.length],
  );

  const query = searchQuery.trim().toLowerCase();
  const matching = (rows: Task[]) => query
    ? rows.filter(task => task.title.toLowerCase().includes(query) ||
        task.tags.some(tag => tag.toLowerCase().includes(query)))
    : rows;
  const sections = {
    overdue: matching(agenda.overdue),
    today: matching(agenda.today),
    future: matching(agenda.future),
  };

  const groupTaskCounts = useMemo(() => {
    const map = new Map<string, { total: number; completed: number }>();
    for (const task of tasks) {
      if (task.deleted) continue;
      const id = listIdFor(task);
      const count = map.get(id) ?? { total: 0, completed: 0 };
      count.total++;
      if (task.completed) count.completed++;
      map.set(id, count);
    }
    return map;
  }, [tasks]);

  // --- Handlers ---

  const onRefresh = useCallback(() => reloadData(), [reloadData]);

  const handleToggleComplete = useCallback((id: string) => toggleComplete(id), [toggleComplete]);

  const handleDeleteTask = useCallback(
    (id: string) => {
      showDialog(tr("永久删除"), tr("此操作不可撤销，确认删除？"), [
        { text: tr("取消"), style: 'cancel' },
        { text: tr("删除"), style: 'destructive', onPress: async () => {
          if (!(await permanentDeleteTask(id))) showDialog(tr("删除失败"), tr("请稍后重试"));
        } },
      ]);
    },
    [tr, permanentDeleteTask],
  );

  const handleEmptyTrash = useCallback(() => {
    showDialog(tr("清空回收站"), tr("将永久删除所有回收站中的任务，确认？"), [
      { text: tr("取消"), style: 'cancel' },
      { text: tr("清空"), style: 'destructive', onPress: () => emptyTrash() },
    ]);
  }, [tr, emptyTrash]);

  const openFABSheet = useCallback(() => {
    if (activeFilter === 'lists') {
      openTaskInput({ kind: 'createList' }, addButton.current);
    } else {
      setSearchQuery('');
      openTaskInput({ kind: 'createTask', onCreated: task => setRevealId(task.id) }, addButton.current);
    }
  }, [activeFilter, openTaskInput]);

  // --- Render helpers ---

  if (!initialFilter) return null;

  return (
    <View className="flex-1" style={{ backgroundColor: isDark ? '#111827' : '#F9FAFB' }}>
      <FilterPill
        tabs={filterTabs}
        activeId={activeFilter}
        swipePosition={progress}
        onChange={(id) => useViewState.setState({ filter: id as FilterId })}
      />

      <SectionPager tab="tasks">
        {taskSections.map((filter) => {
          if (filter === 'lists') {
            const directory = (
              <ScrollView {...listScroll} nestedScrollEnabled className="flex-1"
                contentContainerStyle={{ paddingBottom: fabPosition.bottom + 64 }}
                refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} />}>
                <View className="pt-2" style={{ marginHorizontal: 16, gap: 10 }}>
                  {lists.map((g) => (
                    <ListCard
                      key={g.id}
                      list={g}
                      onAction={(action) => {
                        if (action === 'rename') return openTaskInput({ kind: 'renameList', group: g });
                        if (g.id === defaultListId) return;
                        showDialog(
                          tr("删除清单"),
                          tr("删除「{0}」？清单里的任务会移至「{1}」。", g.label, defaultName),
                          [
                            { text: tr("取消"), style: 'cancel' },
                            {
                              text: tr("删除"),
                              style: 'destructive',
                              onPress: () => {
                                void deleteGroup(g.id).catch(() =>
                                  showDialog(tr("删除失败"), tr("请稍后重试")),
                                );
                              },
                            },
                          ],
                        );
                      }}
                      taskCount={groupTaskCounts.get(g.id)?.total ?? 0}
                      completedCount={groupTaskCounts.get(g.id)?.completed ?? 0}
                      onPress={() => useViewState.setState({ listId: g.id })}
                    />
                  ))}
                </View>
              </ScrollView>
            );
            return (
              <View key={filter} style={{ width }}
                accessibilityElementsHidden={activeFilter !== filter}
                pointerEvents={activeFilter === filter ? 'auto' : 'none'}
                importantForAccessibility={activeFilter === filter ? 'auto' : 'no-hide-descendants'}>
                <ListSlide active={!!group} enabled={!!group && listVisible && !detailBlocked && !settingsOpen}
                  onBack={closeList} directory={directory}
                  detail={group ? <TaskListDetail key={group.id} group={group} active={listVisible && !settingsOpen}
                    onBack={closeList} onBlockChange={setDetailBlocked} /> : null} />
              </View>
            );
          }
          const currentTasks = filter === 'today' ? [] : matching(filter === 'done' ? doneTasks : trashTasks);
          const empty = filter === 'today'
            ? !sections.overdue.length && !sections.today.length && !sections.future.length
            : currentTasks.length === 0;
          const renderTask = (t: Task) => (
            <TaskCard
              key={t.id}
              task={t}
              today={today}
              metadataRowHeight={metadataRowHeight}
              boundaryId={filterTaskBoundary(filter, t.id)}
              onToggleComplete={filter === 'today' ? complete : handleToggleComplete}
              completing={filter === 'today' && t.completed}
              onPress={(id) =>
                router.push({
                  pathname: '/filter/[filter]/[taskId]',
                  params: { filter, taskId: id },
                })
              }
              onDelete={filter === 'trash' ? handleDeleteTask : undefined}
              showDeleteButton={filter === 'trash'}
              allowFocus={filter === 'today'}
              onAction={async (action, task) => {
                if (action === 'focus') return openTaskFocus(task.id);
                if (action === 'rename') return openTaskInput({ kind: 'renameTask', task });
                if (action === 'permanent') return handleDeleteTask(task.id);
                if (action === 'trash' || action === 'restore') {
                  const changed = await setTasksTrashed([task.id], action === 'trash');
                  if (!changed.length) showDialog(tr("操作失败"), tr("请稍后重试"));
                }
              }}
            />
          );
          return (
            <View
              key={filter}
              style={{ width }}
              accessibilityElementsHidden={activeFilter !== filter}
              pointerEvents={activeFilter === filter ? 'auto' : 'none'}
              importantForAccessibility={activeFilter === filter ? 'auto' : 'no-hide-descendants'}
            >
              {/* Search bar */}
              <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 3 }}>
                <View
                  className="flex-row items-center rounded-2xl px-3 py-2.5"
                  style={{
                    backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
                    borderWidth: 1,
                    borderColor: isDark ? '#374151' : '#DDE3EA',
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: isDark ? 0.3 : 0.08,
                    shadowRadius: 8,
                    elevation: 3,
                  }}
                >
                  <Ionicons
                    name="search-outline"
                    size={18}
                    color={isDark ? '#6B7280' : '#9CA3AF'}
                  />
                  <TextInput
                    className="flex-1 ml-2 text-sm"
                    style={{ color: isDark ? '#E5E7EB' : '#1F2937' }}
                    placeholder={tr("搜索任务…")}
                    placeholderTextColor={isDark ? '#4B5563' : '#9CA3AF'}
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                    returnKeyType="search"
                  />
                  {searchQuery.length > 0 && (
                    <Pressable onPress={() => setSearchQuery('')}>
                      <Ionicons name="close-circle" size={18} color="#9CA3AF" />
                    </Pressable>
                  )}
                </View>
              </View>

              <ScrollView
                {...(filter === 'today' ? todayScroll : filter === 'done' ? doneScroll : trashScroll)}
                className="flex-1"
                nestedScrollEnabled
                contentContainerStyle={{ paddingBottom: fabPosition.bottom + 64 }}
                refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} />}
                keyboardShouldPersistTaps="handled"
              >
                {empty ? (
                  <EmptyState
                    icon={filter === 'today' ? 'sunny-outline' : filter === 'done' ? 'checkmark-done-outline' : 'trash-outline'}
                    text={query ? tr("没有匹配的任务") : filter === 'today' ? tr("今天没有待办任务")
                      : filter === 'done' ? tr("还没有已完成的任务") : tr("回收站为空")}
                  />
                ) : filter === 'today' ? (
                  <TodayAgenda sections={sections} searching={!!query} scroll={todayScroll.ref} release={release}
                    revealId={revealId} onRevealed={() => setRevealId(undefined)} renderTask={renderTask} />
                ) : (
                  <View className="gap-2 pt-2" style={{ paddingHorizontal: 16 }}>
                    {currentTasks.map(renderTask)}
                  </View>
                )}
              </ScrollView>
              {filter === 'trash' && trashTasks.length > 0 && (
                <View
                  className="absolute left-0 right-0 items-center"
                  pointerEvents="box-none"
                  style={{ bottom: fabPosition.bottom }}
                >
                  <Pressable
                    onPress={handleEmptyTrash}
                    className={`flex-row items-center px-5 py-2.5 rounded-full border ${isDark ? 'bg-red-950 border-red-900 active:bg-red-900' : 'bg-red-50 border-red-100 active:bg-red-100'}`}
                  >
                    <Ionicons name="trash-outline" size={16} color="#EF4444" />
                    <Text className="text-red-500 font-medium text-sm ml-1.5">{tr("清空回收站")}</Text>
                  </Pressable>
                </View>
              )}
            </View>
          );
        })}
      </SectionPager>

      <Animated.View
        ref={addButton}
        collapsable={false}
        className="absolute w-14 h-14 z-30"
        style={[fabPosition, addButtonStyle]}
        accessibilityElementsHidden={!canCreate}
        importantForAccessibility={canCreate ? 'auto' : 'no-hide-descendants'}
      >
        <Transition.Boundary
          id={todayCreateBoundary}
          enabled={activeFilter === 'today'}
          disabled={!canCreate}
          onPress={openFABSheet}
          accessibilityRole="button"
          accessibilityLabel={activeFilter === 'lists' ? tr("新建清单") : tr("新建任务")}
          style={{
            flex: 1,
            borderRadius: 100,
            backgroundColor: pageThemes.tasks.color,
            justifyContent: 'center',
            alignItems: 'center',
            shadowColor: pageThemes.tasks.color,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.3,
            shadowRadius: 8,
            elevation: 6,
          }}
        >
          <Animated.View style={plusStyle}>
            <Ionicons name="add" size={28} color="#fff" />
          </Animated.View>
        </Transition.Boundary>
      </Animated.View>
    </View>
  );
}

function EmptyState({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View className="items-center justify-center py-24">
      <Ionicons name={icon} size={48} color="#D1D5DB" />
      <Text className="text-gray-400 text-sm mt-3">{text}</Text>
    </View>
  );
}
