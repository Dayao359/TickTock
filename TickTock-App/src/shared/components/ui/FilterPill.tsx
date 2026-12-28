import { useEffect, useState } from 'react';
import { View, Pressable } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  useSharedValue,
  useAnimatedStyle,
  interpolateColor,
  useDerivedValue,
  useReducedMotion,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useTabPan } from '@/shared/components/navigation/SwipeableTabPager';
import { useUIStore } from '@/state/ui/useUIStore';

interface Tab {
  id: string;
  label: string;
  count: number;
}

interface FilterPillProps {
  tabs: Tab[];
  activeId: string;
  swipePosition?: SharedValue<number>;
  swipeEnabled?: boolean;
  onChange: (id: string) => void;
}

export default function FilterPill({ tabs, activeId, onChange, swipePosition, swipeEnabled = true }: FilterPillProps) {
  const isDark = useUIStore((s) => s.isDark);
  const [width, setWidth] = useState(0);
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.id === activeId),
  );
  const slot = tabs.length ? width / tabs.length : 0;
  const tapPosition = useSharedValue(index);
  const position = swipePosition ?? tapPosition;
  const reducedMotion = useReducedMotion();
  const pager = useTabPan();
  const startSlot = useSharedValue(0);
  const last = tabs.length - 1;
  const select = (next: number) => onChange(tabs[next].id);
  const drag = Gesture.Pan()
    .enabled(swipeEnabled && slot > 0 && last > 0)
    .activeOffsetX([-6, 6])
    .failOffsetY([-12, 12])
    .maxPointers(1)
    .onBegin(({ x }) => {
      startSlot.value = clamp(Math.floor(x / slot), 0, last);
    })
    .onUpdate(({ translationX }) => {
      position.value = clamp(startSlot.value + translationX / slot, 0, last);
    })
    .onEnd(({ translationX }, success) => {
      const end = clamp(startSlot.value + translationX / slot, 0, last);
      const next = success ? Math.round(end) : index;
      position.value = reducedMotion ? next : withTiming(next, { duration: 160 });
      if (next !== index) scheduleOnRN(select, next);
    });
  if (pager) drag.blocksExternalGesture(pager);
  useEffect(() => {
    // Same tracking frequency and damping ratio as the bottom bar's liquid lens.
    if (swipePosition) return;
    tapPosition.value = reducedMotion
      ? index
      : withSpring(index, { mass: 1, stiffness: 729, damping: 37.8 });
  }, [index, tapPosition, swipePosition, reducedMotion]);
  const capsuleStyle = useAnimatedStyle(() => {
    const travel = Math.min(1, Math.abs(index - position.value));
    const center = clamp(position.value, 0, last);
    return {
      transform: [
        { translateX: slot * center },
        { scaleX: 1 + travel * 0.09 },
        { scaleY: 1 - travel * 0.06 },
      ],
    };
  });

  return (
    <View className="py-2" style={{ paddingHorizontal: 16 }}>
      <View
        className="rounded-full p-1"
        style={{
          backgroundColor: isDark ? 'rgba(31,41,55,0.9)' : 'rgba(255,255,255,0.8)',
          borderWidth: 1,
          borderColor: isDark ? 'rgba(75,85,99,0.5)' : 'rgba(229,231,235,1)',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: isDark ? 0.3 : 0.08,
          shadowRadius: 12,
          elevation: 4,
        }}
      >
        <GestureDetector gesture={drag}>
          <View
            collapsable={false}
            className="flex-row items-center"
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          >
            {slot > 0 && (
              <Animated.View
                pointerEvents="none"
                className="absolute left-0 top-0 bottom-0 bg-blue-500 rounded-full"
                style={[{ width: slot }, capsuleStyle]}
              />
            )}
            {tabs.map((tab, i) => (
              <PillItem
                key={tab.id}
                tab={tab}
                index={i}
                position={position}
                isActive={activeId === tab.id}
                onPress={() => onChange(tab.id)}
              />
            ))}
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

function PillItem({
  tab,
  index,
  position,
  isActive,
  onPress,
}: {
  tab: Tab;
  index: number;
  position: SharedValue<number>;
  isActive: boolean;
  onPress: () => void;
}) {
  const intensity = useDerivedValue(() => Math.max(0, 1 - Math.abs(position.value - index)));
  const dark = useUIStore(s => s.isDark);
  const labelStyle = useAnimatedStyle(() => ({
    color: interpolateColor(intensity.value, [0, 1], [dark ? '#CBD5E1' : '#6B7280', '#FFFFFF']),
  }));
  const badgeStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(intensity.value, [0, 1], [dark ? '#374151' : '#F3F4F6', dark ? '#1E40AF' : '#60A5FA']),
  }));
  const countStyle = useAnimatedStyle(() => ({
    color: interpolateColor(intensity.value, [0, 1], ['#9CA3AF', '#FFFFFF']),
  }));

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: isActive }}
      className="relative flex-1"
    >
      <View className="flex-row justify-center items-center px-1 py-1.5 z-10">
        <Animated.Text
          numberOfLines={1}
          adjustsFontSizeToFit
          className="text-sm font-medium"
          style={labelStyle}
        >
          {tab.label}
        </Animated.Text>
        {tab.count > 0 && (
          <Animated.View
            className="ml-1.5 px-1.5 py-0.5 rounded-full min-w-[20px] items-center"
            style={badgeStyle}
          >
            <Animated.Text className="text-[10px] font-medium" style={countStyle}>
              {tab.count}
            </Animated.Text>
          </Animated.View>
        )}
      </View>
    </Pressable>
  );
}
