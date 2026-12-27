import { clamp, useAnimatedStyle, type DerivedValue } from 'react-native-reanimated';

// The container scales with its page. Its glyph fades in after the first quarter.
export function useActionPop(visibility: DerivedValue<number>, enabled: boolean) {
  const button = useAnimatedStyle(() => ({
    transform: [{ scale: visibility.value }],
    opacity: clamp(visibility.value * 12, 0, 1),
    pointerEvents: enabled && visibility.value >= 0.99 ? 'auto' : 'none',
  }));
  const glyph = useAnimatedStyle(() => ({
    opacity: clamp((visibility.value - 0.25) / 0.65, 0, 1),
  }));
  return { button, glyph };
}
