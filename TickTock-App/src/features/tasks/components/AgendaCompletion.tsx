import { useCallback, useLayoutEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSpring, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';

// Timing reference: gluestack Task list. Only the presentation waits for the tick.
const strikeMs = 280;
const settleMs = 420;
const fadeMs = 140;
const moveMs = 300;

export function useAgendaCompletion() {
  const reduced = useReducedMotion();
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  const release = useCallback((id: string) => {
    setLeaving(previous => {
      if (!previous.has(id)) return previous;
      const next = new Set(previous);
      next.delete(id);
      return next;
    });
  }, []);
  const retain = useCallback((id: string) => {
    if (!reduced) setLeaving(previous => new Set(previous).add(id));
  }, [reduced]);
  const complete = useCallback((id: string) => {
    const { tasks, toggleComplete } = useWorkspaceStore.getState();
    const task = tasks.find(item => item.id === id);
    if (!task || task.completed || task.deleted) return;
    retain(id);
    return toggleComplete(id);
  }, [retain]);
  return { leaving, retain, complete, release };
}

// Keep the child at its measured height while its space closes. This moves the
// following rows and whole sections together without scaling the card itself.
export function CompletionSlot({ leaving, id, release, children }: {
  leaving: boolean; id?: string; release?: (id: string) => void; children: ReactNode;
}) {
  const height = useSharedValue(0);
  const size = useSharedValue(1);
  const opacity = useSharedValue(1);
  useLayoutEffect(() => {
    if (!leaving) return;
    // Finish fading before the space starts closing visibly, even for the last row of a group.
    opacity.value = withDelay(settleMs - fadeMs / 2, withTiming(0, { duration: fadeMs }));
    size.value = withDelay(settleMs, withTiming(0, {
      duration: moveMs, easing: Easing.inOut(Easing.cubic),
    }, finished => {
      if (finished && id && release) scheduleOnRN(release, id);
    }));
    return () => {
      // A failed write, a search change or closing a section can interrupt the exit.
      opacity.value = 1;
      size.value = 1;
      if (id && release) release(id);
    };
  }, [leaving, id, release, opacity, size]);
  const space = useAnimatedStyle(() => ({
    height: size.value === 1 ? 'auto' : height.value * size.value,
  }));
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={space} pointerEvents={leaving ? 'none' : 'auto'}
      importantForAccessibility={leaving ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={leaving}>
      {/* Composite the elevated card as a unit so its shadow cannot bleed through the fading background. */}
      <Animated.View style={[id ? styles.row : styles.header, fade]}
        needsOffscreenAlphaCompositing={leaving} renderToHardwareTextureAndroid={leaving}
        onLayout={event => { height.value = event.nativeEvent.layout.height; }}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}

export function CompletingCheck({ children }: { children: ReactNode }) {
  const scale = useSharedValue(0.75);
  const pulse = useSharedValue(0);
  useLayoutEffect(() => {
    scale.value = withSpring(1, { damping: 11, stiffness: 260, mass: 0.6 });
    pulse.value = withTiming(1, { duration: settleMs, easing: Easing.out(Easing.cubic) });
  }, [scale, pulse]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const halo = useAnimatedStyle(() => ({
    opacity: 0.32 * (1 - pulse.value), transform: [{ scale: 1 + pulse.value }],
  }));
  return (
    <Animated.View style={pop}>
      <Animated.View style={[styles.halo, halo]} />
      {children}
    </Animated.View>
  );
}

export function CompletingTitle({ title, dark }: { title: string; dark: boolean }) {
  const progress = useSharedValue(0);
  useLayoutEffect(() => {
    progress.value = withTiming(1, { duration: strikeMs, easing: Easing.out(Easing.cubic) });
  }, [progress]);
  const color = useAnimatedStyle(() => ({
    color: interpolateColor(progress.value, [0, 1], [dark ? '#E5E7EB' : '#1F2937', '#9CA3AF']),
  }));
  const line = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  return (
    <View style={styles.title}>
      <Animated.Text style={color} className="text-base font-medium" numberOfLines={1}>{title}</Animated.Text>
      <Animated.View style={[styles.line, line]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexShrink: 0, marginHorizontal: -8, paddingHorizontal: 8, paddingTop: 1, paddingBottom: 5 },
  header: { flexShrink: 0 },
  halo: { ...StyleSheet.absoluteFillObject, borderRadius: 11, backgroundColor: '#22C55E' },
  title: { alignSelf: 'flex-start', maxWidth: '100%' },
  line: { position: 'absolute', top: '50%', left: 0, right: 0, height: 1.5, backgroundColor: '#9CA3AF', transformOrigin: 'left center' },
});
