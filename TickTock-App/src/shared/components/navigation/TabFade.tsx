import { useId } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUIStore } from '@/state/ui/useUIStore';

// Reverse the search edge fade behind the floating controls. Keep touches
// and the native glass sampling surface independent from this overlay.
export default function TabFade() {
  const color = useUIStore(s => s.isDark) ? '#111827' : '#F9FAFB';
  const id = 'tabs' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const { bottom } = useSafeAreaInsets();
  return <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bottom + 100 }}>
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0} />
          <Stop offset="0.26" stopColor={color} stopOpacity={0.55} />
          <Stop offset="0.68" stopColor={color} stopOpacity={0.96} />
          <Stop offset="1" stopColor={color} />
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  </View>;
}
