import { useEffect } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

interface SkeletonProps {
  width: DimensionValue;
  height: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonBlock({ width, height, borderRadius = 8, style }: SkeletonProps) {
  const opacity = useSharedValue(0.3);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(withTiming(1, { duration: 800 }), withTiming(0.3, { duration: 800 })),
      -1,
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: '#E5E7EB',
        },
        animatedStyle,
        style,
      ]}
    />
  );
}

export function TaskCardSkeleton() {
  return (
    <View className="bg-white mx-4 mb-2 rounded-2xl p-4" style={{ elevation: 1 }}>
      <View className="flex-row items-center">
        <SkeletonBlock width={22} height={22} borderRadius={4} />
        <View className="ml-3 flex-1">
          <SkeletonBlock width="70%" height={16} />
          <SkeletonBlock width="40%" height={12} style={{ marginTop: 8 }} />
        </View>
      </View>
    </View>
  );
}

export function TaskListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <View className="pt-2">
      {Array.from({ length: count }).map((_, i) => (
        <TaskCardSkeleton key={i} />
      ))}
    </View>
  );
}

export function StatsCardSkeleton() {
  return (
    <View className="flex-row flex-wrap px-4 pt-4 gap-3">
      {[1, 2, 3, 4].map((i) => (
        <View key={i} className="flex-1 min-w-[45%] bg-gray-50 rounded-xl p-4">
          <SkeletonBlock width={80} height={14} />
          <SkeletonBlock width={60} height={28} style={{ marginTop: 12 }} />
          <SkeletonBlock width={50} height={12} style={{ marginTop: 8 }} />
        </View>
      ))}
    </View>
  );
}

export function ChartSkeleton() {
  return (
    <View className="mx-4 mt-4 bg-white rounded-xl p-4" style={{ elevation: 1 }}>
      <SkeletonBlock width={140} height={18} />
      <SkeletonBlock width="100%" height={200} style={{ marginTop: 16 }} borderRadius={12} />
    </View>
  );
}
