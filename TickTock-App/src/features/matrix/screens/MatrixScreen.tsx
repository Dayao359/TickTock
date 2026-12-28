import { useTranslation } from '@/shared/i18n';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { memo, useState, useLayoutEffect, useMemo, useCallback, useRef, type ReactNode } from 'react';
import { StyleSheet, View, Text, Pressable, RefreshControl } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Transition from 'react-native-screen-transitions';
import Animated, {
  useSharedValue, useDerivedValue, cancelAnimation, type SharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { filterTaskBoundary, matrixCreateBoundary } from '@/features/tasks/listMotion';
import type { Task } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { getTaskQuadrantKey, QUADRANT_COLORS } from '@/shared/lib/matrixUtils';

const ANIM_CONFIG = { duration: 250, easing: Easing.bezier(0.2, 0, 0.2, 1) };
const MatrixTaskBoundary = Transition.createBoundaryComponent(Pressable);

const QUADRANTS = [
  {
    key: 'q1',
    title: '紧急且重要',
    subtitle: '立即去做',
    color: QUADRANT_COLORS.q1,
    bgColor: '#FEF2F2',
    darkBgColor: '#1C1917',
    icon: 'flame-outline' as const,
  },
  {
    key: 'q2',
    title: '重要不紧急',
    subtitle: '计划去做',
    color: QUADRANT_COLORS.q2,
    bgColor: '#FFFBEB',
    darkBgColor: '#1C1917',
    icon: 'star-outline' as const,
  },
  {
    key: 'q3',
    title: '紧急不重要',
    subtitle: '交给别人',
    color: QUADRANT_COLORS.q3,
    bgColor: '#EFF6FF',
    darkBgColor: '#1C1917',
    icon: 'flash-outline' as const,
  },
  {
    key: 'q4',
    title: '不紧急不重要',
    subtitle: '可以放弃',
    color: QUADRANT_COLORS.q4,
    bgColor: '#F3F4F6',
    darkBgColor: '#1C1917',
    icon: 'ellipse-outline' as const,
  },
] as const;

function QuadrantSection({ index, expanded, height, visibleHeights, header, children, onMeasure }: {
  index: number; expanded: boolean; height: number; visibleHeights: SharedValue<number[]>;
  header: (chevron: ReactNode) => ReactNode; children: ReactNode; onMeasure: (index: number, height: number) => void;
}) {
  const [headerBottom, setHeaderBottom] = useState(0);
  const offset = useDerivedValue(() => {
    let y = 0;
    for (let i = 0; i < index; i++) y += visibleHeights.value[i];
    return y;
  });
  const headerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${height ? 180 * visibleHeights.value[index] / height : 0}deg` }],
  }));
  // Move the clipping edge, then counter-translate the content so text stays at full size.
  const clipStyle = useAnimatedStyle(() => ({
    opacity: visibleHeights.value[index] > 0 ? 1 : 0,
    transform: [{ translateY: offset.value + visibleHeights.value[index] - height }],
  }));
  const bodyStyle = useAnimatedStyle(() => ({ transform: [{ translateY: height - visibleHeights.value[index] }] }));
  return <>
    <Animated.View style={[{ marginBottom: 12 }, headerStyle]} onLayout={({ nativeEvent: { layout } }) => setHeaderBottom(layout.y + layout.height)}>
      {header(<Animated.View style={chevronStyle}><Ionicons name="chevron-down" size={20} color={QUADRANTS[index].color} /></Animated.View>)}
    </Animated.View>
    <Animated.View pointerEvents={expanded ? 'box-none' : 'none'} accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
      style={[{ position: 'absolute', top: headerBottom, left: 0, right: 0, overflow: 'hidden' }, clipStyle]}>
      <Animated.View style={bodyStyle} onLayout={e => onMeasure(index, e.nativeEvent.layout.height)}>{children}</Animated.View>
    </Animated.View>
  </>;
}

const QuadrantTasks = memo(function QuadrantTasks({ items, color, isDark, onOpen, onToggle }: {
  items: Task[]; color: string; isDark: boolean; onOpen: (id: string) => void; onToggle: (id: string) => void;
}) {
  const tr = useTranslation();
  return (
    <View
      className="mt-1 rounded-xl px-3 py-2"
      style={{ backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }}
    >
      {items.length === 0 ? (
        <Text
          className="text-sm py-3 text-center"
          style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}
        >
          {tr("暂无任务")}
        </Text>
      ) : (
        items.map((task) => (
          <View
            key={task.id}
            className="flex-row items-center"
          >
            <Pressable
              onPress={() => onToggle(task.id)}
              hitSlop={8}
              className="mr-3"
            >
              <Ionicons
                name={task.completed ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={task.completed ? color : isDark ? '#4B5563' : '#D1D5DB'}
              />
            </Pressable>
            <MatrixTaskBoundary id={filterTaskBoundary('matrix', task.id)}
              accessibilityRole="button" accessibilityLabel={task.title} onPress={() => onOpen(task.id)}
              style={{ flex: 1, paddingVertical: 10 }}>
            <Text
              className="text-sm"
              style={{
                color: task.completed
                  ? isDark
                    ? '#6B7280'
                    : '#9CA3AF'
                  : isDark
                    ? '#E5E7EB'
                    : '#374151',
                textDecorationLine: task.completed ? 'line-through' : 'none',
              }}
              numberOfLines={1}
            >
              {task.title}
            </Text>
            </MatrixTaskBoundary>
          </View>
        ))
      )}
    </View>
  );
});

export default function MatrixScreen() {
  const tr = useTranslation();
  const router = useRouter();
  const tasks = useWorkspaceStore(s => s.tasks);
  const loading = useWorkspaceStore(s => s.loading);
  const reloadData = useWorkspaceStore(s => s.reloadData);
  const toggleComplete = useWorkspaceStore(s => s.toggleComplete);
  const isDark = useUIStore((s) => s.isDark);
  const backgroundColor = isDark ? '#111827' : '#F9FAFB';

  const [expandedQuadrants, setExpandedQuadrants] = useState<Set<string>>(() => new Set());
  const [heights, setHeights] = useState(() => QUADRANTS.map(() => 0));
  const measureBody = useCallback((index: number, height: number) => {
    setHeights(old => old[index] === height ? old : old.map((value, i) => i === index ? height : value));
  }, []);
  const target = useMemo(() => QUADRANTS.map((q, i) => expandedQuadrants.has(q.key) ? heights[i] : 0), [expandedQuadrants, heights]);
  const total = target.reduce((sum, value) => sum + value, 0);
  const visibleHeights = useSharedValue<number[]>(QUADRANTS.map(() => 0));
  const [reserved, setReserved] = useState(0);
  const generation = useRef(0);
  const settle = useCallback((id: number, size: number) => {
    if (generation.current === id) setReserved(size);
  }, []);
  useLayoutEffect(() => {
    const id = ++generation.current;
    setReserved(previous => Math.max(previous, total));
    visibleHeights.value = withTiming(target, ANIM_CONFIG, finished => {
      if (finished) scheduleOnRN(settle, id, total);
    });
    return () => { generation.current++; cancelAnimation(visibleHeights); };
  }, [target, total, visibleHeights, settle]);

  const quadrantTasks = useMemo(() => {
    const grouped: Record<string, Task[]> = { q1: [], q2: [], q3: [], q4: [] };
    for (const task of tasks) {
      if (!task.deleted) grouped[getTaskQuadrantKey(task)].push(task);
    }
    return grouped;
  }, [tasks]);

  const toggleExpanded = useCallback((key: string) => {
    setExpandedQuadrants((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleTaskPress = useCallback((taskId: string) => router.push({
    pathname: '/filter/[filter]/[taskId]', params: { filter: 'matrix', taskId },
  }), [router]);

  return (
    <View className="flex-1" style={{ backgroundColor }}>

      <EdgeScrollView
        edgeColor={backgroundColor}
        showsVerticalScrollIndicator={false}
        className="flex-1 px-4"
        removeClippedSubviews={false}
        style={{ backgroundColor }}
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={reloadData} />}
      >
        <View>
        {QUADRANTS.map((q, index) => {
          const items = quadrantTasks[q.key] || [];
          const expanded = expandedQuadrants.has(q.key);

          return (
            <QuadrantSection key={q.key} index={index} expanded={expanded} visibleHeights={visibleHeights}
              height={heights[index]} onMeasure={measureBody} header={chevron => (
              <View className="rounded-2xl flex-row items-center px-4 py-3.5" style={{ backgroundColor: isDark ? q.darkBgColor : q.bgColor }}>
                <Pressable accessibilityRole="button" accessibilityLabel={tr(q.title)} accessibilityState={{ expanded }}
                  onPress={() => toggleExpanded(q.key)} style={StyleSheet.absoluteFill} />
                <View pointerEvents="none" className="w-3 h-3 rounded-full mr-3" style={{ backgroundColor: q.color }} />
                <View pointerEvents="none" className="flex-1">
                  <Text className="text-base font-bold" style={{ color: q.color }}>
                    {tr(q.title)}
                  </Text>
                  <Text
                    className="text-xs mt-0.5"
                    style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}
                  >
                    {tr(q.subtitle)} ({items.length})
                  </Text>
                </View>
                <Transition.Boundary id={matrixCreateBoundary(q.key)} accessibilityRole="button"
                  accessibilityLabel={tr("在{0}中添加任务", tr(q.title))}
                  style={{ padding: 6, marginRight: 8 }}
                  onPress={() => router.push({ pathname: '/today/new', params: { quadrant: q.key } })}>
                  <Ionicons name="add" size={22} color={pageThemes.matrix.color} />
                </Transition.Boundary>
                <View pointerEvents="none" className="p-1.5">
                  {chevron}
                </View>
              </View>

              )}>
              <QuadrantTasks items={items} color={q.color} isDark={isDark} onOpen={handleTaskPress} onToggle={toggleComplete} />
            </QuadrantSection>
          );
        })}
        <View pointerEvents="none" style={{ height: Math.max(total, reserved) }} />
        </View>
      </EdgeScrollView>

    </View>
  );
}
