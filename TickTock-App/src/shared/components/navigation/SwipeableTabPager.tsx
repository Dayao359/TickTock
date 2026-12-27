import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import BottomTabs, { TabBlurTarget } from './BottomTabs';
import PageHeader from './PageHeader';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  clamp,
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type DerivedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { useViewState } from '@/shared/lib/workspaceResume';
import { useUIStore } from '@/state/ui/useUIStore';
import { hourglassSections, SectionPositions, taskSections } from './SectionPager';

const TabPan = createContext<ReturnType<typeof Gesture.Pan> | null>(null);
type Detail = { tab: string; title: string; back: () => void };
export const DetailHeader = createContext<(detail: Detail | null) => void>(() => {});
export const tabSwipeThreshold = 14;

export function useTabPan() {
  return useContext(TabPan);
}

// Give a horizontal control, or a sheet covering the page, first use of its own gestures.
export function TabSwipeBoundary({
  children,
  scrollable = false,
}: {
  children: ReactElement;
  scrollable?: boolean;
}) {
  const pager = useTabPan();
  const gesture = useMemo(() => {
    const local = scrollable ? Gesture.Native() : Gesture.Pan().activeOffsetX([-8, 8]);
    return pager ? local.blocksExternalGesture(pager) : null;
  }, [pager, scrollable]);
  return gesture ? <GestureDetector gesture={gesture}>{children}</GestureDetector> : children;
}

function pageOffsets(count: number, selected: number, drag = 0) {
  'worklet';
  return Array.from({ length: count }, (_, i) => i - selected + drag);
}

interface PagerProps {
  routes: readonly { key: string; name: string }[];
  index: number;
  renderPage: (key: string) => ReactElement;
  onSelect: (name: string) => void;
  headerRight?: ReactNode;
  renderTaskAction?: (visibility: DerivedValue<number>, active: boolean) => ReactNode;
}

export default function SwipeableTabPager({
  routes,
  index,
  renderPage,
  onSelect,
  headerRight,
  renderTaskAction,
}: PagerProps) {
  const { width } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const count = routes.length;
  const taskTab = routes.findIndex(route => route.name === 'tasks');
  const hourglassTab = routes.findIndex(route => route.name === 'countdown');
  const initialFilter = useUIStore(s => s.initialTaskFilter);
  const filter = useViewState(s => s.filter);
  const section = useViewState(s => s.section);
  const taskIndex = taskSections.indexOf(filter ?? initialFilter ?? 'today');
  const hourglassIndex = hourglassSections.indexOf(section);
  const tasks = useSharedValue(taskIndex);
  const countdown = useSharedValue(hourglassIndex);
  const positions = useMemo(() => ({ tasks, countdown }), [tasks, countdown]);
  const lastTask = taskSections.length - 1;
  const lastHourglass = hourglassSections.length - 1;
  useLayoutEffect(() => {
    tasks.value = reducedMotion ? taskIndex : withTiming(taskIndex, { duration: 180 });
  }, [tasks, taskIndex, reducedMotion]);
  useLayoutEffect(() => {
    countdown.value = reducedMotion ? hourglassIndex : withTiming(hourglassIndex, { duration: 180 });
  }, [countdown, hourglassIndex, reducedMotion]);
  const selected = useSharedValue(index);
  const tabPosition = useSharedValue(index);
  const tabTint = useSharedValue(index);
  const blurTarget = useRef<View | null>(null);
  const [allPagesReady, setAllPagesReady] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [neighboursReady, setNeighboursReady] = useState(false);
  useEffect(() => {
    // Let the selected tab paint before mounting the adjacent tabs for swipe previews.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setNeighboursReady(true));
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const offsets = useSharedValue(pageOffsets(count, index));
  // Follow the task page itself, including long jumps and cancelled swipes.
  const taskVisibility = useDerivedValue(() => {
    if (reducedMotion) return index === taskTab ? 1 : 0;
    return clamp(1 - Math.abs(offsets.value[taskTab] ?? 1), 0, 1);
  });
  const touchDownX = useSharedValue(0);
  const dragging = useSharedValue(false);
  const crossingTabs = useSharedValue(false);
  const pagerGesture = useDerivedValue(() => ({
    dragging: crossingTabs.value,
    position: crossingTabs.value ? tabPosition.value : selected.value,
  }));

  const settle = useCallback(
    (next: number) => {
      'worklet';
      cancelAnimation(offsets);
      dragging.value = false;
      crossingTabs.value = false;
      selected.value = next;
      tabTint.value = next;
      const rest = pageOffsets(count, next);
      if (reducedMotion) {
        offsets.value = rest;
        tabPosition.value = next;
        return;
      }
      const start = [...offsets.value];
      // A distant tab enters from the edge, just like its immediate neighbor.
      start[next] = clamp(start[next], -1, 1);
      const end = start.map((left, i) => {
        if (i === next) return 0;
        if (Math.abs(left) >= 1) return left;
        return left < start[next] ? -1 : 1;
      });
      offsets.value = start;
      const duration = 120 + 140 * Math.abs(start[next]);
      const timing = { duration, easing: Easing.bezier(0.2, 0.65, 0.25, 1) };
      tabPosition.value = withTiming(next, timing);
      offsets.value = withTiming(end, timing, (finished) => {
        if (finished) offsets.value = rest;
      });
    },
    [count, crossingTabs, dragging, offsets, reducedMotion, selected, tabPosition, tabTint],
  );

  // Tab presses, deep links and back navigation all use the router's selected index.
  useLayoutEffect(() => {
    scheduleOnUI(() => {
      'worklet';
      if (selected.value !== index) settle(index);
    });
  }, [index, selected, settle]);

  const selectPage = (next: number) => onSelect(routes[next].name);
  const preview = (position: number) => {
    'worklet';
    offsets.value = pageOffsets(count, position);
    tabPosition.value = position;
    tabTint.value = position;
  };
  const finish = (next: number) => {
    'worklet';
    const changed = selected.value !== next;
    settle(next);
    if (changed) scheduleOnRN(selectPage, next);
  };
  const commitSwipe = (tab: number, part: number) => {
    if (tab === taskTab) useViewState.setState({ filter: taskSections[part] });
    if (tab === hourglassTab) useViewState.setState({ section: hourglassSections[part] });
    if (tab !== index) selectPage(tab);
  };
  const openDrawer = () => useUIStore.getState().setIsSettingsOpen(true);
  // A drag moves one section or crosses one tab boundary. Enter a tab at its nearest section.
  const swipeTarget = (current: number, step: number) => {
    'worklet';
    const part = current === taskTab ? taskIndex : current === hourglassTab ? hourglassIndex : 0;
    const last = current === taskTab ? lastTask : current === hourglassTab ? lastHourglass : 0;
    if (!step || (part + step >= 0 && part + step <= last)) {
      return { tab: current, part: part + step };
    }
    const tab = current + step;
    const entry = tab === taskTab ? lastTask : tab === hourglassTab ? lastHourglass : 0;
    return { tab, part: step > 0 ? 0 : entry };
  };
  const snapSection = (position: SharedValue<number>, next: number) => {
    'worklet';
    if (position.value !== next) position.value = reducedMotion ? next : withTiming(next, { duration: 160 });
  };
  const rest = (tab: number, part: number) => {
    'worklet';
    snapSection(tasks, tab === taskTab ? part : taskIndex);
    snapSection(countdown, tab === hourglassTab ? part : hourglassIndex);
    settle(tab);
  };
  const pan = Gesture.Pan()
    .activeOffsetX([-tabSwipeThreshold, tabSwipeThreshold])
    .failOffsetY([-tabSwipeThreshold, tabSwipeThreshold])
    .maxPointers(1)
    .onBegin(({ absoluteX }) => {
      touchDownX.value = absoluteX;
      if (!neighboursReady) scheduleOnRN(setNeighboursReady, true);
    })
    .onStart(() => {
      cancelAnimation(offsets);
      dragging.value = true;
    })
    .onUpdate(({ absoluteX }) => {
      if (!dragging.value) return;
      const current = selected.value;
      const travel = clamp((touchDownX.value - absoluteX) / width, -1, 1);
      const target = swipeTarget(current, Math.sign(travel));
      const fraction = Math.abs(travel);
      tasks.value = target.tab === taskTab
        ? current === taskTab ? taskIndex + (target.part - taskIndex) * fraction : target.part
        : taskIndex;
      countdown.value = target.tab === hourglassTab
        ? current === hourglassTab ? hourglassIndex + (target.part - hourglassIndex) * fraction : target.part
        : hourglassIndex;
      const tab = clamp(target.tab, 0, count - 1);
      const nextPosition = current + (tab - current) * fraction;
      if (nextPosition !== current || crossingTabs.value) preview(nextPosition);
      crossingTabs.value = nextPosition !== current;
    })
    .onEnd(({ absoluteX, velocityX }, completed) => {
      if (!dragging.value) return;
      const current = selected.value;
      if (!completed) {
        rest(current, swipeTarget(current, 0).part);
        return;
      }
      const drag = clamp((absoluteX - touchDownX.value) / width, -1, 1);
      const projected = drag + clamp((velocityX / width) * 0.15, -0.45, 0.45);
      // Reversing towards the starting point can cancel a swipe, but can only open
      // the opposite page once the finger actually crosses the starting point.
      const step =
        Math.abs(projected) >= 0.32 && Math.sign(projected) === Math.sign(drag)
          ? -Math.sign(drag)
          : 0;
      const target = swipeTarget(current, step);
      if (target.tab < 0 || target.tab >= count || !step) {
        rest(current, swipeTarget(current, 0).part);
        if (target.tab < 0) scheduleOnRN(openDrawer);
        return;
      }
      rest(target.tab, target.part);
      scheduleOnRN(commitSwipe, target.tab, target.part);
    })
    .onFinalize(() => {
      if (dragging.value) rest(selected.value, swipeTarget(selected.value, 0).part);
    });

  return (
    <>
      <PageHeader routes={routes} index={index} offsets={offsets}
        rightAction={headerRight ?? renderTaskAction?.(taskVisibility, index === taskTab)}
        detail={detail?.tab === routes[index].name ? detail : undefined} />
      <TabBlurTarget ref={blurTarget} style={{ flex: 1 }}>
        <SectionPositions.Provider value={positions}>
          <TabPan.Provider value={pan}>
            <GestureDetector gesture={pan} touchAction="pan-y">
              <View style={styles.viewport} collapsable={false}>
                {routes.map((route, i) => (
                  <TabPage
                    key={route.key}
                    page={i}
                    index={index}
                    width={width}
                    offsets={offsets}
                    allPagesReady={allPagesReady}
                    neighboursReady={neighboursReady}
                  >
                    {() => (
                      <DetailHeader.Provider value={setDetail}>
                        {renderPage(route.key)}
                      </DetailHeader.Provider>
                    )}
                  </TabPage>
                ))}
              </View>
            </GestureDetector>
          </TabPan.Provider>
        </SectionPositions.Provider>
      </TabBlurTarget>
      <BottomTabs
        activeTab={routes[index].name}
        onTabPress={onSelect}
        blurTarget={blurTarget}
        position={tabPosition}
        pagerGesture={pagerGesture}
        tint={tabTint}
        onScrubStart={() => setAllPagesReady(true)}
        onScrub={preview}
        onScrubEnd={finish}
      />
    </>
  );
}

function TabPage({
  page,
  index,
  width,
  offsets,
  allPagesReady,
  neighboursReady,
  children,
}: {
  page: number;
  index: number;
  width: number;
  offsets: SharedValue<number[]>;
  allPagesReady: boolean;
  neighboursReady: boolean;
  children: () => ReactElement;
}) {
  const nearby = page === index || allPagesReady || (neighboursReady && Math.abs(page - index) <= 1);
  const [loaded, setLoaded] = useState(nearby);
  if (nearby && !loaded) setLoaded(true);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: offsets.value[page] * width }],
  }));
  if (!nearby && !loaded) return null;
  const active = page === index;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, style]}
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    >
      {children()}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ viewport: { flex: 1, overflow: 'hidden' } });
