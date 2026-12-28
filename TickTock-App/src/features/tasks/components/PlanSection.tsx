import { useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  clamp, Easing, useAnimatedStyle, useReducedMotion,
  useSharedValue, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation, appLocale } from '@/shared/i18n';
import { drawerTiming } from '@/shared/components/navigation/swipeMotion';
import { useUIStore } from '@/state/ui/useUIStore';
import type { Task } from '@/shared/types';
import { planDateLabel, reorderPlan } from '../dailyPlan';
import { PlanContext } from '../useDailyPlan';
import { RoutineContext } from '../routines';
import { CompletionSlot } from './AgendaCompletion';
import { AgendaSection } from './TodayAgenda';

type Icon = keyof typeof Ionicons.glyphMap;
export type PlannerTarget = { mode: 'week' | 'pick'; x: number; y: number };
type Open = (target: PlannerTarget) => void;

function Tool({ icon, label, press, disabled, compact }: {
  icon: Icon; label: string; press: (e: GestureResponderEvent) => void; disabled?: boolean; compact?: boolean;
}) {
  const dark = useUIStore(s => s.isDark);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled}
    style={[styles.tool, compact && { width: 34 }, disabled && { opacity: 0.35 }]}
    onPress={press}>
    <Ionicons name={icon} size={compact ? 21 : 18} color={dark ? '#90B5FF' : '#2765DB'} />
  </Pressable>;
}

export function PlanDate({ today, open }: { today: string; open: Open }) {
  const routines = useContext(RoutineContext);
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const locale = appLocale();
  return <View style={styles.date}>
    <Text style={{ color: dark ? '#EEF3FC' : '#1D283A', fontWeight: '600', fontSize: 15 }}>
      {planDateLabel(today, locale, 'date')}
    </Text>
    <Text style={{ color: dark ? '#B1C0D1' : '#526175', fontSize: 13, flex: 1 }}>
      {planDateLabel(today, locale, 'weekday')}
    </Text>
    {routines && <Tool label={tr('任务模板')} icon="copy-outline"
      press={({ nativeEvent: e }) => routines.open({ kind: 'library', origin: { x: e.pageX, y: e.pageY } })} />}
    <Tool label={tr('未来七天')} icon="calendar-outline"
      press={({ nativeEvent: e }) => open({ mode: 'week', x: e.pageX, y: e.pageY })} />
  </View>;
}

type Drag = { id: string; from: number; to: number; dy: number; size: number };
const rest: Drag = { id: '', from: -1, to: -1, dy: 0, size: 0 };
type SortProps = {
  index: number; ids: string[]; base: string[]; task: Task; children: ReactNode;
  sorting: boolean; progress: SharedValue<number>;
  drag: SharedValue<Drag>; heights: SharedValue<Record<string, number>>;
  move: (from: number, to: number) => void;
};

function SortRow({ index, ids, base, task, drag, heights, children, move, sorting, progress }: SortProps) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const reduced = useReducedMotion();
  const id = task.id;
  const pan = Gesture.Pan().enabled(sorting).maxPointers(1).minDistance(0)
    .onStart(() => {
      drag.value = { id, from: index, to: index, dy: 0, size: heights.value[id] || 66 };
    })
    .onUpdate(({ translationY }) => {
      const dir = translationY > 0 ? 1 : -1;
      let to = index, distance = 0;
      for (let i = index + dir; i >= 0 && i < ids.length; i += dir) {
        const h = heights.value[ids[i]] || 66;
        if (Math.abs(translationY) > distance + h / 2) to = i;
        distance += h;
      }
      drag.value = { id, from: index, to, size: drag.value.size, dy: dir * clamp(Math.abs(translationY), 0, distance) };
    })
    .onFinalize((_, success) => {
      const { from, to } = drag.value;
      if (drag.value.id !== id) return;
      if (success && to !== from) scheduleOnRN(move, from, to);
      else drag.value = rest;
    });

  // Keep native rows in their original slots throughout a sort session. Drag,
  // release and arrows all target the same transform, including unequal heights.
  const position = useAnimatedStyle(() => {
    if (!sorting) return { zIndex: 0, transform: [{ translateY: 0 }] };
    const d = drag.value;
    const active = ids[d.from] === d.id;
    const held = active && d.id === id;
    let offset = 0;
    for (let i = 0; i < index; i++) offset += heights.value[ids[i]] || 66;
    for (let i = 0; i < base.length && base[i] !== id; i++) offset -= heights.value[base[i]] || 66;
    if (active) {
      if (held) offset += d.dy;
      else if (index > d.from && index <= d.to) offset -= d.size;
      else if (index < d.from && index >= d.to) offset += d.size;
    }
    return { zIndex: held ? 2 : 0, transform: [
      { translateY: held || reduced ? offset : withTiming(offset, drawerTiming()) },
    ] };
  });
  const controls = useAnimatedStyle(() => ({
    opacity: progress.value, transform: [{ translateX: (1 - progress.value) * 14 }],
  }));
  const up = tr('上移'), down = tr('下移');
  return <Animated.View style={position} onLayout={e => {
    const height = e.nativeEvent.layout.height;
    if (height && heights.value[id] !== height) heights.value = { ...heights.value, [id]: height };
  }}>
    <View pointerEvents={sorting ? 'none' : 'auto'} importantForAccessibility={sorting ? 'no-hide-descendants' : 'auto'}
      accessibilityElementsHidden={sorting}>{children}</View>
    <Animated.View style={[styles.controls, controls]} pointerEvents={sorting ? 'auto' : 'none'}
      importantForAccessibility={sorting ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!sorting}>
      <Tool compact icon="chevron-up" label={up + ' ' + task.title} disabled={index === 0} press={() => move(index, index - 1)} />
      <Tool compact icon="chevron-down" label={down + ' ' + task.title} disabled={index === ids.length - 1} press={() => move(index, index + 1)} />
      <GestureDetector gesture={pan}>
        <View style={styles.tool} accessible accessibilityRole="adjustable"
          accessibilityLabel={tr('拖动排序 {0}', task.title)}
          accessibilityActions={[{ name: 'decrement', label: up }, { name: 'increment', label: down }]}
          onAccessibilityAction={({ nativeEvent }) => move(index, index + (nativeEvent.actionName === 'increment' ? 1 : -1))}>
          <Ionicons name="reorder-three-outline" size={24} color={dark ? '#B1C0D1' : '#657891'} />
        </View>
      </GestureDetector>
    </Animated.View>
  </Animated.View>;
}

type Props = {
  rows: Task[]; selected?: ReadonlySet<string>; pick: (tasks: Task[]) => void;
  searching: boolean; sorting: boolean; toggleSort: () => void;
  release: (id: string) => void;
  render: (task: Task) => ReactNode;
};
export function PlanSection({ rows, selected, pick, searching, sorting, toggleSort, render, release }: Props) {
  const tr = useTranslation();
  const plan = useContext(PlanContext);
  const reduced = useReducedMotion();
  const progress = useSharedValue(sorting ? 1 : 0);
  const slots = useRef<string[]>([]);
  const drag = useSharedValue<Drag>(rest);
  const heights = useSharedValue<Record<string, number>>({});
  const ids = rows.map(t => t.id);
  const order = plan?.ids;
  const byId = new Map(rows.map(t => [t.id, t]));
  const base = sorting && slots.current.length === ids.length && slots.current.every(id => byId.has(id))
    ? slots.current : ids;
  useLayoutEffect(() => { slots.current = base; }, [base]);
  useLayoutEffect(() => {
    progress.value = reduced ? Number(sorting) : withTiming(Number(sorting), {
      duration: 320, easing: Easing.inOut(Easing.quad),
    });
  }, [sorting, progress, reduced]);
  useLayoutEffect(() => { drag.value = rest; }, [drag, order, sorting]);
  if (!plan) return null;
  const move = (from: number, to: number) => {
    const next = reorderPlan(plan.ids, ids, from, to);
    if (next === plan.ids || !plan.save(next)) drag.value = rest;
  };
  const reorder = !selected && !searching && rows.length > 1 ? toggleSort : undefined;
  const tools = sorting && <Tool icon="checkmark" label={tr('排好了')} press={toggleSort} />;
  return <View style={{ paddingHorizontal: 16 }}>
    <AgendaSection section="plan" rows={rows} selected={selected} onSelectGroup={pick}
      searching={searching} reveal={sorting} tools={tools} onReorder={reorder}>
      {base.map(id => {
        const task = byId.get(id)!;
        return <SortRow key={id} index={ids.indexOf(id)}
          {...{ ids, base, task, drag, heights, move, sorting, progress }}>
          <CompletionSlot id={id} leaving={task.completed} release={release}>
            {render(task)}
          </CompletionSlot>
        </SortRow>;
      })}
    </AgendaSection>
  </View>;
}

const styles = StyleSheet.create({
  date: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, paddingRight: 16, gap: 10 },
  tool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  controls: { position: 'absolute', right: 0, top: 1, bottom: 5, flexDirection: 'row', alignItems: 'center' },
});
