import { useTranslation } from '@/shared/i18n';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { useState, type RefObject } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BlurView } from 'expo-blur';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  clamp,
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useUIStore } from '@/state/ui/useUIStore';

export { BlurTargetView as TabBlurTarget } from 'expo-blur';

const TABS = [
  { key: 'tasks', label: '任务', icon: 'checkbox' },
  { key: 'matrix', label: '矩阵', icon: 'grid' },
  { key: 'focus', label: '专注', icon: 'timer' },
  { key: 'countdown', label: '沙漏', icon: 'hourglass' },
  { key: 'stats', label: '统计', icon: 'bar-chart' },
] as const;

export interface BottomTabsProps {
  activeTab: string;
  onTabPress: (key: string) => void;
  blurTarget: RefObject<View | null>;
  position: SharedValue<number>;
  pagerGesture: SharedValue<{ position: number; dragging: boolean }>;
  tint: SharedValue<number>;
  onScrubStart: () => void;
  onScrub: (position: number) => void;
  onScrubEnd: (index: number) => void;
}

export default function BottomTabs({
  activeTab,
  onTabPress,
  blurTarget,
  position,
  tint,
  onScrubStart,
  onScrub,
  onScrubEnd,
}: BottomTabsProps) {
  const insets = useSafeAreaInsets();
  const isDark = useUIStore((s) => s.isDark);
  const reducedMotion = useReducedMotion();
  const [rowWidth, setRowWidth] = useState(0);
  const slot = rowWidth / TABS.length;
  const activeIndex = TABS.findIndex((tab) => tab.key === activeTab);
  const travel = useDerivedValue(() => {
    if (reducedMotion) return 0;
    const betweenTabs = 2 * Math.abs(position.value - Math.round(position.value));
    return Math.min(1, Math.max(betweenTabs, Math.abs(tint.value - position.value)));
  });
  const capsuleStyle = useAnimatedStyle(() => ({
    opacity: 1 - 0.65 * travel.value,
    transform: [
      { translateX: slot * position.value },
      { scaleX: 1 + 0.06 * travel.value },
      { scaleY: 1 - 0.035 * travel.value },
    ],
  }));
  const track = (x: number) => {
    'worklet';
    return clamp(x / slot - 0.5, 0, TABS.length - 1);
  };
  const scrub = Gesture.Pan()
    .enabled(slot > 0)
    .activeOffsetX([-7, 7])
    .failOffsetY([-14, 14])
    .onStart(({ x }) => {
      scheduleOnRN(onScrubStart);
      onScrub(track(x));
    })
    .onUpdate(({ x }) => onScrub(track(x)))
    .onEnd(({ x }, completed) => onScrubEnd(completed ? Math.round(track(x)) : activeIndex));

  return (
    <View
      style={[
        styles.dock,
        { bottom: Math.max(insets.bottom, 12), shadowOpacity: isDark ? 0.23 : 0.1 },
      ]}
    >
      <View
        style={[
          styles.glass,
          {
            borderColor: isDark ? 'rgba(235,245,255,0.19)' : 'rgba(255,255,255,0.88)',
            backgroundColor: isDark ? 'rgba(24,32,46,0.62)' : 'rgba(252,254,254,0.60)',
          },
        ]}
      >
        <BlurView
          intensity={58}
          tint={isDark ? 'dark' : 'light'}
          blurTarget={blurTarget}
          blurMethod={Platform.OS === 'android' ? 'dimezisBlurViewSdk31Plus' : undefined}
          blurReductionFactor={2}
          style={StyleSheet.absoluteFill}
        />
        <GestureDetector gesture={scrub} touchAction="none">
          <View
            collapsable={false}
            onLayout={(e) => setRowWidth(e.nativeEvent.layout.width)}
            style={styles.row}
          >
            {slot > 0 && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.capsule,
                  {
                    width: slot - 2,
                    backgroundColor: isDark ? 'rgba(211,228,250,0.18)' : 'rgba(73,91,88,0.13)',
                    borderColor: isDark ? 'rgba(235,245,255,0.15)' : 'rgba(255,255,255,0.50)',
                  },
                  capsuleStyle,
                ]}
              />
            )}
            {TABS.map((tab, i) => (
              <TabItem
                key={tab.key}
                tab={tab}
                index={i}
                active={tab.key === activeTab}
                tint={tint}
                isDark={isDark}
                onPress={() => onTabPress(tab.key)}
              />
            ))}
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

function TabItem({
  tab,
  index,
  active,
  tint,
  isDark,
  onPress,
}: {
  tab: (typeof TABS)[number];
  index: number;
  active: boolean;
  tint: SharedValue<number>;
  isDark: boolean;
  onPress: () => void;
}) {
  const tr = useTranslation();
  const accent = pageThemes[tab.key].color;
  const muted = isDark ? '#AAB1BD' : '#68737D';
  const intensity = useDerivedValue(() => clamp(1 - Math.abs(tint.value - index), 0, 1));
  const outline = useAnimatedStyle(() => ({ opacity: 1 - intensity.value }));
  const filled = useAnimatedStyle(() => ({ opacity: intensity.value }));
  const label = useAnimatedStyle(() => ({
    color: interpolateColor(intensity.value, [0, 1], [muted, accent]),
  }));
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={tr(tab.label)}
      style={styles.button}
    >
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.icon}>
        <Animated.View style={[StyleSheet.absoluteFill, outline]}>
          <Ionicons name={`${tab.icon}-outline`} size={21} color={muted} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, filled]}>
          <Ionicons name={tab.icon} size={21} color={accent} />
        </Animated.View>
      </View>
      <Animated.Text numberOfLines={1} style={[styles.label, label]}>
        {tr(tab.label)}
      </Animated.Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 40,
    borderRadius: 32,
    shadowColor: '#15202B',
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 9,
    elevation: 4,
  },
  glass: {
    overflow: 'hidden',
    borderRadius: 32,
    borderWidth: 1,
    paddingHorizontal: 4,
    paddingVertical: 3,
  },
  row: { height: 49, flexDirection: 'row', alignItems: 'center' },
  capsule: {
    position: 'absolute',
    left: 1,
    top: 1,
    bottom: 1,
    borderRadius: 25,
    borderWidth: StyleSheet.hairlineWidth,
  },
  button: { flex: 1, height: '100%', alignItems: 'center', justifyContent: 'center', gap: 2 },
  icon: { width: 21, height: 22 },
  label: { fontSize: 11, fontWeight: '600', includeFontPadding: false },
});
