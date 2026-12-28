import { scopedAccount } from '@/shared/config/server';
import { useTranslation } from '@/shared/i18n';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { useState, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { PlanContext, useDailyPlan } from '../useDailyPlan';
import { workspaceGeneration } from '@/features/local/context';
import RoutineHost from '../components/RoutineHost';
import { plannedAgenda } from '../dailyPlan';
import { PlanDate, PlanSection, type PlannerTarget } from '../components/PlanSection';
import { PlanningWindow } from '../components/PlanningWindow';
import {
  Keyboard,
  View,
  Text,
  RefreshControl,
  type ScrollView,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { SectionPager, taskSections, useSectionPosition } from '@/shared/components/navigation/SectionPager';
import { usePathname } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useTabPan } from '@/shared/components/navigation/SwipeableTabPager';
import { todayProgress } from '../taskOperations';
import { useTaskControls } from '../components/TaskControls';
import { useTaskBack } from '../components/taskBack';
import TaskSearch from '../components/TaskSearch';
import TrashSection from './TrashSection';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import Transition from 'react-native-screen-transitions';
import Animated, { clamp, useDerivedValue } from 'react-native-reanimated';
import { useActionPop } from '@/shared/components/navigation/useActionPop';
import { useScrollMemory, useViewState } from '@/shared/lib/workspaceResume';
import { filterTaskBoundary, taskFilterLabels, todayCreateBoundary } from '../listMotion';
import { taskAddButtonPosition, taskMetadataHeight } from '../taskLayout';
import { GlassActions } from '@/shared/components/ui/GlassActions';
import type { GlassActionsHandle } from '@/shared/components/ui/glassActionTypes';
import FilterPill from '@/shared/components/ui/FilterPill';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import TaskCard from '@/features/tasks/components/TaskCard';
import ListCard from '../components/ListCard';
import TodayAgenda, { useLocalDay } from '../components/TodayAgenda';
import { useAgendaCompletion } from '../components/AgendaCompletion';
import { defaultListId, listIdFor, matchesTask, searchAllLists, taskLists } from '../taskViews';
import type { Task } from '@/shared/types';
import ListSlide from '../components/ListSlide';
import TaskListDetail, { ListTaskSections } from '../components/TaskListDetail';
import { useOpenTaskInput } from '@/features/tasks/components/TaskInputDialog';
import { useUIStore, type TaskStart } from '@/state/ui/useUIStore';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const trashIndex = taskSections.indexOf('trash');

export default function TasksScreen() {
  const today = useLocalDay();
  const owner = useAuthStore(s => s.localId ? 'local.' + s.localId : s.user?.id ? 'account.' + scopedAccount(s.user.id) : null);
  const plan = useDailyPlan(owner, today);
  const [revealId, setRevealId] = useState<string>();
  return <PlanContext.Provider value={plan}>
    <RoutineHost key={owner + ':' + workspaceGeneration + ':' + today} owner={owner ?? ''} today={today} reveal={setRevealId}>
      <TaskPages today={today} revealId={revealId} setRevealId={setRevealId} />
    </RoutineHost>
  </PlanContext.Provider>;
}

function TaskPages({ today, revealId, setRevealId }: {
  today: string; revealId?: string; setRevealId: (id?: string) => void;
}) {
  const plan = useContext(PlanContext);
  const [windowTarget, setWindowTarget] = useState<PlannerTarget>();
  const [sorting, setSorting] = useState(false);
  const finishSort = useCallback(() => setSorting(false), []);
  const closePlanner = useCallback(() => setWindowTarget(undefined), []);
  const tr = useTranslation();
  const path = usePathname();
  const settingsOpen = useUIStore(s => s.isSettingsOpen);
  const isDark = useUIStore((s) => s.isDark);
  const insets = useSafeAreaInsets();
  const fabPosition = taskAddButtonPosition(insets.bottom);
  const {
    tasks,
    groups,
    hydrated,
    reloadData,
    deleteGroup,
  } = useWorkspaceStore();

  const initialFilter = useUIStore((s) => s.initialTaskFilter);
  const selection = useViewState((s) => s.filter);
  const activeFilter = selection ?? initialFilter ?? 'today';
  const listId = useViewState(s => s.listId);
  const defaultName = useWorkspaceStore(s => s.defaultListName) ?? tr('默认清单');
  const lists = useMemo(() => taskLists(groups, defaultName), [groups, defaultName]);
  const group = lists.find(item => item.id === listId);
  const [{ blocked: detailBlocked, swipeBack: detailBack }, setDetailState] =
    useState<{ blocked: boolean; swipeBack?: () => void }>({ blocked: false });
  const updateDetail = useCallback((blocked: boolean, swipeBack?: () => void) => {
    setDetailState(state => state.blocked === blocked && state.swipeBack === swipeBack ? state : { blocked, swipeBack });
  }, []);
  const closeList = useCallback(() => useViewState.setState({ listId: undefined }), []);
  useEffect(() => {
    if (hydrated && listId && !group) closeList();
  }, [hydrated, listId, group, closeList]);
  const listVisible = path === '/tasks' && activeFilter === 'lists';
  const directoryActive = listVisible && !group && !settingsOpen;
  const todayActive = activeFilter === 'today' && path === '/tasks' && !settingsOpen;
  const { width, fontScale } = useWindowDimensions();
  const metadataRowHeight = taskMetadataHeight(fontScale);
  const progress = useSectionPosition('tasks');
  const [searchQuery, setSearchQuery] = useState('');
  const [listSearch, setListSearch] = useState('');
  const searchingLists = !!listSearch.trim();
  const results = useMemo(() => searchAllLists(tasks, listSearch), [tasks, listSearch]);
  const resultsScroll = useRef<ScrollView>(null);
  const openTaskInput = useOpenTaskInput();
  const addButton = useRef<View>(null);
  const addMenu = useRef<GlassActionsHandle>(null);
  const listScroll = useScrollMemory(searchingLists ? 'tasks-search' : 'tasks-lists');
  const todayScroll = useScrollMemory('tasks-today');
  const { leaving, retain, release } = useAgendaCompletion();
  const agenda = useMemo(() => plannedAgenda(tasks, today, leaving, plan?.ids ?? []), [tasks, today, leaving, plan?.ids]);
  const weekExit = useAgendaCompletion();
  const counts = useMemo(() => todayProgress(tasks, today), [tasks, today]);
  const todayCount = counts.late + counts.remaining;
  const deleted = useMemo(() => tasks.filter(task => task.deleted)
    .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '')), [tasks]);
  const sourceLists = useMemo(() => new Map(lists.map(item => [item.id, item])), [lists]);
  const tabCounts = { lists: lists.length, today: todayCount, trash: deleted.length };
  const filterTabs = taskSections.map(id => ({ id, label: tr(taskFilterLabels[id]), count: tabCounts[id] }));

  const query = searchQuery.trim().toLowerCase();
  const matching = (rows: Task[]) => query ? rows.filter(task => matchesTask(task, query)) : rows;
  const sections = {
    plan: matching(agenda.plan),
    overdue: matching(agenda.overdue),
    today: matching(agenda.today),
    future: matching(agenda.future),
    done: matching(agenda.done),
  };
  const controls = useTaskControls({
    active: todayActive,
    scroll: todayScroll.ref,
    rows: [...sections.plan, ...sections.overdue, ...sections.today, ...sections.future, ...sections.done],
    retain: windowTarget?.mode === 'week' ? weekExit.retain : windowTarget ? undefined : retain,
    inPlanner: !!windowTarget,
    onPlanned: () => {
      if (windowTarget?.mode === 'week') return;
      todayScroll.ref.current?.scrollTo({ y: 0, animated: true });
    },
  });
  const listControls = useTaskControls({
    active: directoryActive && searchingLists,
    scroll: resultsScroll,
    rows: results,
  });
  const [trashBack, setTrashBack] = useState<() => void>();
  const updateTrashBack = useCallback((back?: () => void) => setTrashBack(() => back), []);
  const swipeBack = controls.swipeBack ?? listControls.swipeBack ??
    (activeFilter === 'trash' ? trashBack : listVisible && group ? detailBack : undefined);
  const pager = useTabPan();
  const exitSelection = useMemo(() => {
    const gesture = Gesture.Pan().enabled(!!swipeBack).maxPointers(1)
      .activeOffsetX([-10, 10]).failOffsetY([-12, 12])
      .onEnd(({ translationX, velocityX }, completed) => {
        if (!completed || !swipeBack) return;
        const distance = Math.abs(translationX);
        if (distance >= 52 || (distance >= 22 && Math.abs(velocityX) >= 560 && velocityX * translationX > 0)) {
          scheduleOnRN(swipeBack);
        }
      });
    return pager ? gesture.blocksExternalGesture(pager) : gesture;
  }, [pager, swipeBack]);
  const clearListSearch = useCallback(() => setListSearch(''), []);
  useTaskBack(directoryActive && searchingLists && !listControls.blocked, clearListSearch);
  const hideListAdd = !!group || searchingLists;
  const choosing = !!controls.selected;
  const reordering = sorting && !choosing && !query && sections.plan.length > 1;
  useTaskBack(todayActive && reordering && !controls.blocked, finishSort);
  useEffect(() => {
    if (!todayActive || !plan) closePlanner();
    if (!todayActive || !reordering) finishSort();
  }, [todayActive, plan, reordering, closePlanner, finishSort]);
  const busy = choosing || reordering;
  const canCreate = activeFilter === 'today' ? !busy : activeFilter === 'lists' && !hideListAdd;
  const addVisibility = useDerivedValue(() => {
    if (hideListAdd && busy) return 0;
    if (busy) return clamp(1 - progress.value, 0, 1);
    const beforeTrash = clamp(trashIndex - progress.value, 0, 1);
    return hideListAdd ? Math.min(beforeTrash, clamp(progress.value, 0, 1)) : beforeTrash;
  });
  const { button: addButtonStyle, glyph: plusStyle } = useActionPop(addVisibility, canCreate);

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

  // Only the page the user pulled should display a spinner, never a background reload.
  const [refreshing, setRefreshing] = useState<TaskStart>();
  const onRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(activeFilter);
    try { await reloadData(); } finally { setRefreshing(undefined); }
  }, [activeFilter, refreshing, reloadData]);

  const openFABSheet = useCallback(() => {
    Keyboard.dismiss();
    if (activeFilter === 'lists') {
      openTaskInput({ kind: 'createList' }, addButton.current);
    } else {
      setSearchQuery('');
      openTaskInput({ kind: 'createTask', onCreated: task => setRevealId(task.id) }, addButton.current);
    }
  }, [activeFilter, openTaskInput, setRevealId]);

  function pressAdd() {
    if (activeFilter !== 'today' || !plan) return openFABSheet();
    Keyboard.dismiss();
    addButton.current?.measureInWindow((x, y, w, h) => addMenu.current?.open(x + w / 2, y + h / 2));
  }

  // --- Render helpers ---

  if (!initialFilter) return null;

  return (
    <GestureDetector gesture={exitSelection} touchAction="pan-y">
    <View collapsable={false} className="flex-1" style={{ backgroundColor: isDark ? '#111827' : '#F9FAFB' }}>
      <FilterPill
        swipeEnabled={!swipeBack}
        tabs={filterTabs}
        activeId={activeFilter}
        swipePosition={progress}
        onChange={(id) => useViewState.setState({ filter: id as TaskStart })}
      />

      <SectionPager tab="tasks">
        {taskSections.map((filter) => {
          if (filter === 'lists') {
            const cards = (
              <EdgeScrollView edgeColor={isDark ? '#111827' : '#F9FAFB'} {...listScroll} nestedScrollEnabled
                keyboardShouldPersistTaps="handled" className="flex-1"
                contentContainerStyle={{ paddingBottom: fabPosition.bottom + 64 }}
                refreshControl={<RefreshControl refreshing={refreshing === filter} onRefresh={onRefresh} />}>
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
              </EdgeScrollView>
            );
            const directory = <>
              <TaskSearch active={directoryActive} value={listSearch}
                accessibilityLabel={tr('搜索所有清单中的任务')} onChangeText={text => {
                  resultsScroll.current?.scrollTo({ y: 0, animated: false });
                  setListSearch(text);
                }} />
              {searchingLists ? (
                <EdgeScrollView key="search" edgeColor={isDark ? '#111827' : '#F9FAFB'} ref={resultsScroll} nestedScrollEnabled
                  keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
                  contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: Math.max(fabPosition.bottom + 64, listControls.stepInset + 24) }}>
                  {results.length ? (
                    <ListTaskSections rows={results} today={today} controls={listControls} searching
                      memoryKey="all-lists" sources={sourceLists} />
                  ) : <EmptyState icon="search-outline" text={tr('没有匹配的任务')} />}
                </EdgeScrollView>
              ) : cards}
              {listControls.overlay}
            </>;
            return (
              <View key={filter} style={{ width }}
                accessibilityElementsHidden={activeFilter !== filter}
                pointerEvents={activeFilter === filter ? 'auto' : 'none'}
                importantForAccessibility={activeFilter === filter ? 'auto' : 'no-hide-descendants'}>
                <ListSlide active={!!group} enabled={!!group && listVisible && !detailBlocked && !settingsOpen}
                  onBack={closeList} directory={directory}
                  detail={group ? <TaskListDetail key={group.id} group={group} active={listVisible && !settingsOpen}
                    onBack={closeList} onBlockChange={updateDetail} /> : null} />
              </View>
            );
          }
          if (filter === 'trash') {
            return (
              <View key={filter} style={{ width }}
                accessibilityElementsHidden={activeFilter !== filter}
                pointerEvents={activeFilter === filter ? 'auto' : 'none'}
                importantForAccessibility={activeFilter === filter ? 'auto' : 'no-hide-descendants'}>
                <TrashSection active={activeFilter === filter && path === '/tasks' && !settingsOpen}
                  deleted={deleted} lists={sourceLists} bottom={fabPosition.bottom} onSwipeBackChange={updateTrashBack}
                  refreshing={refreshing === filter} onRefresh={onRefresh} />
              </View>
            );
          }
          const empty = Object.values(sections).every(rows => !rows.length);
          const color = isDark ? '#90B5FF' : '#2765DB';
          const muted = isDark ? '#B6C1CF' : '#526175';
          const renderTask = (task: Task, planned = false) => (
            <TaskCard key={task.id} task={task} today={today} metadataRowHeight={metadataRowHeight}
              planView={planned ? 'plan' : undefined}
              sorting={planned && reordering}
              boundaryId={busy ? undefined : filterTaskBoundary('today', task.id)}
              completing={leaving.has(task.id) && task.completed}
              list={sourceLists.get(listIdFor(task))} {...controls.card(task, planned && !query && sections.plan.length > 1
                ? () => setSorting(true) : undefined)} />
          );
          return (
            <View key={filter} style={{ width }}
              accessibilityElementsHidden={activeFilter !== filter}
              pointerEvents={activeFilter === filter ? 'auto' : 'none'}
              importantForAccessibility={activeFilter === filter ? 'auto' : 'no-hide-descendants'}>
              <TaskSearch active={todayActive} accessibilityLabel={tr('搜索今日任务')}
                value={searchQuery} onChangeText={setSearchQuery} />
              <EdgeScrollView edgeColor={isDark ? '#111827' : '#F9FAFB'} {...todayScroll} className="flex-1" nestedScrollEnabled
                contentContainerStyle={{ paddingBottom: Math.max(fabPosition.bottom + 64, controls.stepInset + 24) }}
                refreshControl={<RefreshControl refreshing={refreshing === filter} onRefresh={onRefresh} />}
                keyboardShouldPersistTaps="handled">
                {!query && !choosing && <PlanDate today={today} open={setWindowTarget} />}
                {!query && counts.total > 0 && (
                  <Pressable accessibilityRole="button" accessibilityLabel={tr('今日进度')}
                    accessibilityValue={{ min: 0, now: counts.done, max: counts.total }}
                    disabled={choosing} onPress={e => controls.open(counts, e.currentTarget)}
                    style={{ minHeight: 42, marginHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={{ color: muted, fontSize: 13 }}>{tr('今日进度')}</Text>
                    <Ionicons name="information-circle-outline" size={15} color={muted} />
                    <View style={{ height: 6, borderRadius: 3, flex: 1, marginHorizontal: 5, backgroundColor: isDark ? '#364763' : '#E1E8F3' }}>
                      <View style={{ height: 6, borderRadius: 3, width: `${100 * counts.done / counts.total}%`,
                        backgroundColor: todayCount ? '#347CF4' : '#129A72' }} />
                    </View>
                    <Text style={{ color: muted }}><Text style={{ fontWeight: '600', color }}>{counts.done}</Text> / {counts.total}</Text>
                  </Pressable>
                )}
                {!query && !todayCount && counts.total > 0 && !leaving.size && !sections.plan.length && (
                  <View className="flex-row justify-center items-center py-4 gap-2">
                    <Ionicons name="checkmark-circle-outline" size={20} color="#10966B" />
                    <Text style={{ color: isDark ? '#62D7B0' : '#128365' }}>{tr('今天的任务都完成了')}</Text>
                  </View>
                )}
                <PlanSection rows={sections.plan} selected={controls.selected} pick={controls.pick}
                  searching={!!query} sorting={reordering} toggleSort={() => setSorting(v => !v)}
                  release={release} render={task => renderTask(task, true)} />
                {empty ? (query ? <EmptyState icon="search-outline" text={tr('没有匹配的任务')} /> : null) :
                  <TodayAgenda sections={sections} searching={!!query} scroll={todayScroll.ref} release={release}
                    selected={controls.selected} onSelectGroup={controls.pick}
                    revealId={revealId} onRevealed={() => setRevealId(undefined)} renderTask={renderTask} />}
              </EdgeScrollView>
            </View>
          );
        })}
      </SectionPager>
      {windowTarget && todayActive ?
        <PlanningWindow target={windowTarget} today={today} tasks={tasks} lists={sourceLists}
          leaving={weekExit.leaving} release={weekExit.release}
          close={closePlanner} overlay={controls.overlay} card={controls.card} /> : controls.overlay}

      {todayActive && plan && <GlassActions ref={addMenu} dark={isDark} items={[
        { id: 'create', title: tr('新建任务'), icon: 'plus' },
        { id: 'pick', title: tr('添加到今日计划'), icon: 'list' },
      ]} onAction={id => {
        if (!canCreate || windowTarget) return;
        if (id === 'create') return openFABSheet();
        setSearchQuery('');
        addButton.current?.measureInWindow((x, y, w, h) => setWindowTarget({ mode: 'pick', x: x + w / 2, y: y + h / 2 }));
      }} />}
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
          onPress={pressAdd}
          accessibilityRole="button"
          accessibilityLabel={tr(activeFilter === 'lists' ? '新建清单' : plan ? '添加任务' : '新建任务')}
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
    </GestureDetector>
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
