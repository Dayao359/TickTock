import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutRectangle } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

export default function EditorExpansion({ active, origin, window, background, children, onCollapsed }: {
  active: boolean;
  onCollapsed?: () => void;
  origin: LayoutRectangle;
  window: Pick<LayoutRectangle, 'width' | 'height'>;
  background: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (active) setMounted(true);
    progress.value = withTiming(active ? 1 : 0, {
      duration: reduced ? 0 : active ? 370 : 330,
      easing: Easing.inOut(Easing.sin),
    }, (finished) => {
      if (finished && !active) {
        scheduleOnRN(setMounted, false);
        if (onCollapsed) scheduleOnRN(onCollapsed);
      }
    });
  }, [active, progress, reduced, onCollapsed]);

  const frame = useAnimatedStyle(() => ({
    left: interpolate(progress.value, [0, 1], [origin.x, 0]),
    top: interpolate(progress.value, [0, 1], [origin.y, 0]),
    width: interpolate(progress.value, [0, 1], [origin.width, window.width]),
    height: interpolate(progress.value, [0, 1], [origin.height, window.height]),
    borderRadius: 24 * (1 - progress.value),
    opacity: interpolate(progress.value, [0, 0.12, 1], [0, 1, 1]),
  }));
  const content = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0.15, 0.65], [0, 1], 'clamp') }));

  return <View style={[StyleSheet.absoluteFill, { display: mounted || active ? 'flex' : 'none' }]}
    pointerEvents={active ? 'auto' : 'none'} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}>
    <Animated.View style={[{ position: 'absolute', overflow: 'hidden', backgroundColor: background }, frame]}>
      <Animated.View style={[{ width: window.width, height: window.height }, content]}>{children}</Animated.View>
    </Animated.View>
  </View>;
}
