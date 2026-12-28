import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, clamp, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Ionicons from '@expo/vector-icons/Ionicons';
import { usePlanMotion } from './usePlanMotion';
import { InlineMenu, MenuHost } from '@/shared/components/ui/AnchoredMenu';
import { CompletionSlot } from './AgendaCompletion';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import { pageOffsets, pageStep, pageTiming, pageTransition, tabSwipeThreshold } from '@/shared/components/navigation/swipeMotion';
import { appLocale, useTranslation } from '@/shared/i18n';
import type { Task, TaskGroup } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { nextWeek, planDateLabel } from '../dailyPlan';
import { byDueTime, listIdFor, matchesTask } from '../taskViews';
import { PlanContext } from '../useDailyPlan';
import type { PlannerTarget } from './PlanSection';
import TaskSearch from './TaskSearch';
import TaskCard from './TaskCard';

type RenderCard = (task: Task) => ReactNode;
type Props = {
  target: PlannerTarget; today: string; tasks: Task[]; lists: Map<string, TaskGroup>;
  close: () => void; overlay: ReactNode;
  leaving?: ReadonlySet<string>; release?: (id: string) => void;
  card: (task: Task) => Pick<React.ComponentProps<typeof TaskCard>, 'onPress' | 'onToggleComplete'>;
};

function DayTasks({ rows, render, empty, release }: { rows: Task[]; render: RenderCard; empty: string; release?: (id: string) => void }) {
  return <FlatList data={rows} keyboardShouldPersistTaps="handled" keyExtractor={task => task.id}
    style={{ flex: 1 }} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}
    renderItem={({ item }) => <CompletionSlot id={item.id} leaving={item.completed} release={release}>{render(item)}</CompletionSlot>}
    ListEmptyComponent={<Text style={styles.empty}>{empty}</Text>} />;
}

function DayPage({ offsets, page, active, width, children }: {
  offsets: SharedValue<number[]>; page: number; active: boolean; width: number; children: ReactNode;
}) {
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: offsets.value[page] * width }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, slide]}
    accessibilityElementsHidden={!active} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    pointerEvents={active ? 'auto' : 'none'}>{children}</Animated.View>;
}

function DayButton({ index, active, position, date, count, select }: {
  index: number; active: boolean; position: SharedValue<number>; date: string; count: number; select: () => void;
}) {
  const tr = useTranslation();
  const locale = appLocale();
  const dark = useUIStore(s => s.isDark);
  const normal = dark ? '#EEF3FC' : '#1D283A';
  const muted = dark ? '#B1C0D1' : '#5D6B80';
  // Color follows the moving pill, including intermediate days and cancelled swipes.
  const ink = useAnimatedStyle(() => ({
    color: interpolateColor(Math.abs(position.value - index), [0.2, 0.8], ['#FFFFFF', normal]),
  }));
  const caption = useAnimatedStyle(() => ({
    color: interpolateColor(Math.abs(position.value - index), [0.2, 0.8], ['#FFFFFF', muted]),
  }));
  return <Pressable accessibilityRole="tab" accessibilityState={{ selected: active }}
    accessibilityLabel={planDateLabel(date, locale, 'full') + ' ' + tr('{0} 项到期', count)}
    style={styles.day} onPress={select}>
    <Animated.Text numberOfLines={1} adjustsFontSizeToFit style={[styles.small, caption]}>{planDateLabel(date, locale, 'weekday')}</Animated.Text>
    <Animated.Text style={[styles.number, ink]}>{Number(date.slice(8))}</Animated.Text>
    <Animated.Text numberOfLines={1} adjustsFontSizeToFit style={[styles.small, caption]}>{tr('{0} 项', count)}</Animated.Text>
  </Pressable>;
}

function Week({ tasks, today, render, leaving, release }: Pick<Props, 'tasks' | 'today' | 'leaving' | 'release'> & { render: RenderCard }) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const reduced = useReducedMotion();
  const days = useMemo(() => nextWeek(tasks, today, leaving), [tasks, today, leaving]);
  const { width: screenWidth } = useWindowDimensions();
  const width = Math.min(screenWidth - 2 * styles.center.paddingHorizontal, styles.panel.maxWidth);
  const [index, setIndex] = useState(0);
  // The opening frame needs the selected day and its swipe neighbour only.
  // Mount the other lists after the first paint, retaining their scroll state.
  const [preloaded, setPreloaded] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPreloaded(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const position = useSharedValue(0);
  const offsets = useSharedValue(pageOffsets(7, 0));
  const current = useSharedValue(0);
  const start = useSharedValue(0);
  const ink = dark ? '#EEF3FC' : '#1D283A';
  const muted = dark ? '#B1C0D1' : '#5D6B80';
  const settle = (next: number) => {
    'worklet';
    current.value = next;
    cancelAnimation(offsets);
    const rest = pageOffsets(7, next);
    if (reduced) {
      position.value = next;
      offsets.value = rest;
    } else {
      const frames = pageTransition(offsets.value, next);
      const timing = pageTiming(frames.start[next]);
      offsets.value = frames.start;
      position.value = withTiming(next, timing);
      offsets.value = withTiming(frames.end, timing, finished => {
        if (finished) offsets.value = rest;
      });
    }
    scheduleOnRN(setIndex, next);
  };
  const swipe = Gesture.Pan().maxPointers(1).enabled(width > 0)
    .activeOffsetX([-tabSwipeThreshold, tabSwipeThreshold])
    .failOffsetY([-tabSwipeThreshold, tabSwipeThreshold])
    .onBegin(e => { start.value = e.absoluteX; })
    .onStart(() => { cancelAnimation(position); cancelAnimation(offsets); })
    .onUpdate(e => {
      if (reduced) return;
      position.value = clamp(current.value + clamp((start.value - e.absoluteX) / width, -1, 1), 0, 6);
      offsets.value = pageOffsets(7, position.value);
    })
    .onEnd((e, success) => {
      const drag = clamp((e.absoluteX - start.value) / width, -1, 1);
      settle(clamp(current.value + (success ? pageStep(drag, e.velocityX / width) : 0), 0, 6));
    });
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * (width - 24) / 7 }] }));
  const locale = appLocale();
  return <GestureDetector gesture={swipe} touchAction="pan-y">
    <View style={styles.viewport}>
      <View style={styles.caption}>
        <Text style={[styles.name, { color: ink }]}>{planDateLabel(days[0].date, locale, 'short')} — {planDateLabel(days[6].date, locale, 'short')}</Text>
        <Text style={{ color: muted, fontSize: 12 }}>{tr('待办 {0} 项', days.reduce((n, d) => n + d.rows.length, 0))}</Text>
      </View>
      <View style={styles.strip}>
        <Animated.View pointerEvents="none" style={[styles.highlight, { width: (width - 24) / 7 }, pill]} />
        {days.map(({ date, rows }, i) => <DayButton key={date} index={i} date={date} count={rows.length}
          active={index === i} position={position} select={() => settle(i)} />)}
      </View>
      <View style={styles.viewport}>
        {days.map(({ date, rows }, i) => <DayPage key={date} offsets={offsets} width={width} page={i} active={index === i}>
          <View style={styles.caption}>
            <Text style={[styles.name, { color: ink }]} numberOfLines={1} adjustsFontSizeToFit>
              {planDateLabel(date, locale, 'full')}
            </Text>
            <Text style={{ color: muted, fontSize: 12 }}>{tr('{0} 项到期', rows.length)}</Text>
          </View>
          {(preloaded || Math.abs(i - index) <= 1) &&
            <DayTasks rows={rows} render={render} release={release} empty={tr('这天没有待办任务')} />}
        </DayPage>)}
      </View>
    </View>
  </GestureDetector>;
}

function Picker({ tasks, render }: { tasks: Task[]; render: RenderCard }) {
  const tr = useTranslation();
  const plan = useContext(PlanContext);
  const [query, setQuery] = useState('');
  const rows = useMemo(() => {
    const existing = new Set(plan?.ids);
    const q = query.trim().toLowerCase();
    return tasks.filter(t => !t.completed && !t.deleted && !existing.has(t.id) && matchesTask(t, q)).sort(byDueTime);
  }, [tasks, plan?.ids, query]);
  return <>
    <TaskSearch value={query} onChangeText={setQuery} accessibilityLabel={tr('搜索任务…')} />
    <DayTasks rows={rows} render={render} empty={tr(query ? '没有匹配的任务' : '没有可添加的任务')} />
  </>;
}

export function PlanningWindow({ target, today, tasks, lists, close, overlay, card, leaving, release }: Props) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const plan = useContext(PlanContext);
  const picking = target.mode === 'pick';
  const initialOrder = useRef(plan?.ids);
  const inline = Platform.OS === 'android';
  const { motion, backdrop, begin, dismiss, insets } = usePlanMotion(target, close);
  useEffect(() => {
    if (picking && plan && plan.ids.length > (initialOrder.current?.length ?? 0)) dismiss();
  }, [picking, plan, dismiss]);
  const render = (task: Task) => <TaskCard task={task} today={today} list={lists.get(listIdFor(task))}
    {...card(task)} completing={task.completed && leaving?.has(task.id)} planView={picking ? 'pick' : plan?.ids.includes(task.id) ? 'week' : undefined} />;
  const content = <GestureHandlerRootView accessibilityViewIsModal
    style={[styles.center, inline && styles.inline, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#05080D' }, backdrop]} />
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={dismiss} />
      <Animated.View onLayout={begin} needsOffscreenAlphaCompositing style={[styles.panel, { backgroundColor: dark ? '#1B2028' : '#FFFFFF' }, motion]}>
        <View style={styles.title}>
          <View style={[styles.symbol, { backgroundColor: dark ? '#253656' : '#E8F0FF' }]}>
            <Ionicons name={picking ? 'list-outline' : 'calendar-outline'} size={19} color={dark ? '#93B4FF' : '#2563EB'} />
          </View>
          <Text accessibilityRole="header" style={{ flex: 1, fontSize: 19, fontWeight: '700', color: dark ? '#F3F4F6' : '#18212F' }}>
            {tr(picking ? '添加到今日计划' : '未来七天')}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('关闭')} style={styles.close} onPress={dismiss}>
            <Ionicons name="close" size={22} color={dark ? '#B6C1CF' : '#526175'} />
          </Pressable>
        </View>
        {picking ? <Picker tasks={tasks} render={render} /> : <Week tasks={tasks} today={today} render={render} leaving={leaving} release={release} />}
      </Animated.View>
      {overlay}
    </GestureHandlerRootView>;
  if (inline) return <InlineMenu onClose={dismiss}>
    <MenuHost><PlanContext.Provider value={plan}>{content}</PlanContext.Provider></MenuHost>
  </InlineMenu>;
  return <MotionModal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none"
    onRequestClose={dismiss}>{content}</MotionModal>;
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  panel: { width: '100%', maxWidth: 380, height: '86%', maxHeight: 550, borderRadius: 24, elevation: 12,
    shadowColor: '#000', shadowOpacity: 0.17, shadowRadius: 20, shadowOffset: { width: 0, height: 7 }, paddingBottom: 12 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 18, marginRight: 8, marginTop: 12, marginBottom: 4 },
  symbol: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  viewport: { flex: 1, overflow: 'hidden' },
  caption: { flexDirection: 'row', alignItems: 'center', minHeight: 42, gap: 6, marginHorizontal: 18 },
  name: { flex: 1, fontSize: 14, fontWeight: '600' },
  strip: { flexDirection: 'row', marginHorizontal: 12, marginVertical: 4 },
  highlight: { position: 'absolute', top: 0, bottom: 0, borderRadius: 15, backgroundColor: '#2765DB' },
  day: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 8 },
  list: { paddingHorizontal: 12, paddingBottom: 14 },
  small: { fontSize: 12 },
  number: { fontSize: 17, fontWeight: '700' },
  inline: { ...StyleSheet.absoluteFillObject, zIndex: 1000 },
  empty: { textAlign: 'center', color: '#8793A5', marginTop: 48 },
});
