import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import Animated, {
  Easing, cancelAnimation, clamp, useAnimatedStyle, useDerivedValue, useReducedMotion, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ListBackGesture } from '@/shared/components/ui/ListBackGesture';
import { useUIStore } from '@/state/ui/useUIStore';

const supportsFilterBlur = Platform.OS === 'android' && Platform.Version >= 31;
const clearAt = 0.9;
const maxBlur = 6;
const easing = Easing.out(Easing.cubic);

type Props = { directory: ReactNode; detail: ReactNode; active: boolean; enabled: boolean; onBack: () => void };

export default function ListSlide({ directory, detail, active, enabled, onBack }: Props) {
  const dark = useUIStore(s => s.isDark);
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const progress = useSharedValue(0);
  const target = useRef<View>(null);
  const lastDetail = useRef<ReactNode>(null);
  const activeRef = useRef(active);
  const [exiting, setExiting] = useState(false);
  const finishExit = useCallback(() => {
    if (!activeRef.current) {
      lastDetail.current = null;
      setExiting(false);
    }
  }, []);
  useLayoutEffect(() => {
    activeRef.current = active;
    if (active) lastDetail.current = detail;
  }, [active, detail]);
  useLayoutEffect(() => {
    if (active) setExiting(true);
    progress.value = withTiming(active ? 1 : 0, { duration: reduced ? 0 : 310, easing }, done => {
      if (done && !active) scheduleOnRN(finishExit);
    });
    return () => cancelAnimation(progress);
  }, [active, finishExit, progress, reduced]);

  useEffect(() => {
    if (!active || !enabled) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => back.remove();
  }, [active, enabled, onBack]);

  const track = (fraction: number) => {
    if (!reduced && active && enabled) progress.value = 1 - Math.max(0, Math.min(1, fraction));
  };
  const restore = () => {
    if (active) progress.value = withSpring(1, { damping: 32, stiffness: 340, overshootClamping: true });
  };

  // React Navigation's MIT-licensed forHorizontalIOS (packages/stack/src/TransitionConfigs/
  // CardStyleInterpolators.tsx): the next card travels one width, the previous card 30%.
  // progress is 1 on the detail page. Reveal the directory in focus for the last 10% of travel.
  const blur = useDerivedValue(() => {
    const revealed = 1 - progress.value;
    return reduced ? 0 : clamp(1 - revealed / clearAt, 0, 1);
  });
  const parentStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -0.3 * width * progress.value }],
    ...(supportsFilterBlur && { filter: [{ blur: maxBlur * blur.value }] }),
  }));
  const fallbackStyle = useAnimatedStyle(() => ({ opacity: blur.value }));
  const foreground = useAnimatedStyle(() => {
    const edge = Math.max(0, Math.min(1, progress.value * 10, (1 - progress.value) * 10));
    return { borderTopLeftRadius: 17 * edge, borderBottomLeftRadius: 17 * edge,
      transform: [{ translateX: (1 - progress.value) * width }] };
  });
  return <View style={styles.frame}>
    <Animated.View style={[StyleSheet.absoluteFill, parentStyle]} pointerEvents={active ? 'none' : 'auto'}
      importantForAccessibility={active ? 'no-hide-descendants' : 'auto'} accessibilityElementsHidden={active}>
      {supportsFilterBlur ? directory : <BlurTargetView ref={target} style={styles.fill}>{directory}</BlurTargetView>}
      {!supportsFilterBlur && !reduced && (active || exiting) && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fallbackStyle]} importantForAccessibility="no-hide-descendants">
          <BlurView style={styles.fill} blurTarget={target} blurMethod="dimezisBlurView"
            intensity={55} tint={dark ? 'dark' : 'light'} />
        </Animated.View>
      )}
    </Animated.View>
    {(active || exiting) && (
      <Animated.View style={[StyleSheet.absoluteFill, styles.clip, { backgroundColor: dark ? '#111827' : '#F9FAFB' }, foreground]}
        pointerEvents={active ? 'auto' : 'none'} accessibilityElementsHidden={!active}
        importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}>
        {active ? detail : lastDetail.current}
      </Animated.View>
    )}
    <ListBackGesture enabled={active && enabled} onProgress={track} onCancel={restore} onCommit={onBack} />
  </View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  frame: { flex: 1, overflow: 'hidden' },
  clip: { overflow: 'hidden' },
});
