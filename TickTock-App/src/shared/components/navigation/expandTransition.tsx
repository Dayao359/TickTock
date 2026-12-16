import { useRef, type RefObject } from 'react';
import { Platform, StyleSheet, type View, type ViewProps } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  type AnimatedProps,
} from 'react-native-reanimated';
import {
  useScreenAnimation,
  useScreenState,
  type ScreenContentComponentProps,
} from 'react-native-screen-transitions';
import type { BlankStackNavigationOptions } from 'react-native-screen-transitions/blank-stack';
import { useUIStore } from '@/state/ui/useUIStore';

const AnimatedBlur = Animated.createAnimatedComponent(BlurView);
const sceneStyle = { flex: 1 } as const;

function smoothRamp(progress: number, end: number) {
  'worklet';
  const t = Math.min(1, Math.max(0, progress / end));
  return t * t * (3 - 2 * t);
}

function ExpandBackdrop({ target }: { target: RefObject<View | null> }) {
  const dark = useUIStore(s => s.isDark);
  const animation = useScreenAnimation();
  const blur = useDerivedValue(() => {
    const next = animation.value.next;
    if (!next?.meta?.expandFromCard || next.transitionProgress >= 1) return 0;
    return smoothRamp(next.transitionProgress, 0.54);
  });
  const opacity = useAnimatedStyle(() => ({ opacity: blur.value, display: blur.value > 0 ? 'flex' : 'none' }));
  const intensity = useAnimatedProps(() => ({ intensity: Platform.OS === 'android' ? 90 : 90 * blur.value }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, opacity]}>
      <AnimatedBlur
        tint={dark ? 'dark' : 'default'}
        style={StyleSheet.absoluteFill}
        blurTarget={target}
        blurMethod="dimezisBlurViewSdk31Plus"
        // Android's RenderEffect can fail at zero or near-zero radii. Crossfade a fixed blur.
        intensity={Platform.OS === 'android' ? 90 : 0}
        animatedProps={Platform.OS === 'android' ? undefined : intensity}
      />
    </Animated.View>
  );
}

export function ExpandScene({
  styles,
  props,
  pointerEvents,
  children,
}: ScreenContentComponentProps) {
  const target = useRef<View>(null);
  const { index, routes } = useScreenState();
  return (
    <Animated.View
      style={styles}
      animatedProps={props as AnimatedProps<ViewProps>['animatedProps']}
      pointerEvents={pointerEvents}
    >
      <BlurTargetView ref={target} style={sceneStyle} pointerEvents="box-none">
        {children}
      </BlurTargetView>
      {/* Sample the scene directly below the destination, including on nested pushes. */}
      {index >= 0 && index + 1 < routes.length && <ExpandBackdrop target={target} />}
    </Animated.View>
  );
}

export function expandFrom(id: string): BlankStackNavigationOptions {
  return {
    meta: { expandFromCard: true },
    gestureEnabled: false,
    navigationMaskEnabled: Platform.OS !== 'android',
    transitionSpec: {
      open: { duration: 370, easing: Easing.inOut(Easing.sin) },
      close: { duration: 330, easing: Easing.inOut(Easing.sin) },
    },
    screenStyleInterpolator: ({ bounds, focused, active }) => {
      'worklet';
      const boundary = bounds(id);
      const zoom = boundary.navigation.zoom({
        target: 'fullscreen',
        borderRadius: 24,
        backgroundScale: 1,
        backdropOpacity: 0,
      });
      if (!zoom.content || !('style' in zoom.content)) return zoom;
      const progress = active.transitionProgress;
      if (focused) {
        return {
          ...zoom,
          content: {
            style: { ...zoom.content.style, overflow: 'hidden', opacity: smoothRamp(progress, 0.46) },
          },
        };
      }
      // Let the destination grow while the original row or button fades in place.
      const sourceId = boundary.link()?.id;
      if (sourceId && zoom[sourceId]) {
        zoom[sourceId] = { style: { transform: [], opacity: 1 - smoothRamp(progress, 0.52) } };
      }
      return zoom;
    },
  };
}
