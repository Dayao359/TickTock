import { useCallback, useRef } from 'react';
import { Keyboard, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { floatingMotion } from '@/shared/components/ui/floatingMotion';

// Start on layout so the header and body enter together even on a cold mount.
export function usePlanMotion(origin: { x: number; y: number } | undefined, close: () => void) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const closing = useRef(false);
  const opened = useRef(false);
  const dx = origin ? origin.x - width / 2 : 0;
  const dy = origin ? origin.y - (height + insets.top - insets.bottom) / 2 : 0;
  const motion = useAnimatedStyle(() => ({
    ...floatingMotion(progress.value, reduced, dx, dy),
    opacity: !reduced && progress.value > 0 ? 1 : progress.value,
  }));
  const backdrop = useAnimatedStyle(() => ({ opacity: progress.value * 0.38 }));
  const dismiss = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    if (reduced || !opened.current) return close();
    progress.value = withTiming(0, { duration: 180, easing: Easing.in(Easing.cubic) }, finished => {
      if (finished) scheduleOnRN(close);
    });
  }, [close, progress, reduced]);
  const begin = useCallback(() => {
    if (opened.current || closing.current) return;
    opened.current = true;
    progress.value = reduced ? 1 : withTiming(1, { duration: 250, easing: Easing.bezier(0.2, 0, 0.2, 1) });
  }, [progress, reduced]);
  return { motion, backdrop, begin, dismiss, insets };
}
