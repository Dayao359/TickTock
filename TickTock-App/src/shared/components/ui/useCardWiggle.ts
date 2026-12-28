import { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

export function useCardWiggle() {
  const tilt = useSharedValue(0);
  const reduced = useReducedMotion();
  const feedback = useAnimatedStyle(() => ({ transform: [{ rotateZ: `${tilt.value}deg` }] }));
  const wiggle = () => {
    'worklet';
    if (reduced) return;
    tilt.value = withSequence(
      withTiming(-0.65, { duration: 45 }),
      withTiming(0.45, { duration: 60 }),
      withTiming(0, { duration: 70 }),
    );
  };
  return { feedback, wiggle };
}
