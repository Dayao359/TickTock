import { useTranslation } from '@/shared/i18n';
import type { ReactNode } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  clamp,
  useAnimatedStyle,
  useReducedMotion,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUIStore } from '@/state/ui/useUIStore';

import { pageThemes } from './pageThemes';

interface Props {
  routes: readonly { key: string; name: string }[];
  index: number;
  offsets: SharedValue<number[]>;
  rightAction?: ReactNode;
}

function MovingTitle({
  name,
  index,
  offsets,
}: {
  name: string;
  index: number;
  offsets: SharedValue<number[]>;
}) {
  const reduced = useReducedMotion();
  const { title, color } = pageThemes[name] ?? { title: name, color: '#1F2937' };
  const motion = useAnimatedStyle(() => {
    const offset = clamp(offsets.value[index] ?? 1, -1, 1);
    return {
      opacity: 1 - Math.abs(offset),
      transform: [{ translateX: reduced ? 0 : 25 * offset }],
    };
  });
  return (
    <Animated.Text
      className="text-xl font-extrabold"
      numberOfLines={1}
      style={[styles.title, { color }, motion]}
    >
      {title}
    </Animated.Text>
  );
}

export default function PageHeader({ routes, index, offsets, rightAction }: Props) {
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const setIsSettingsOpen = useUIStore((s) => s.setIsSettingsOpen);
  const isDark = useUIStore((s) => s.isDark);
  return (
    <View
      className="px-4 pb-2 flex-row items-center"
      style={{ paddingTop: insets.top + 4, backgroundColor: isDark ? '#111827' : '#F9FAFB' }}
    >
      <View className="w-10 items-start">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("打开侧边栏")}
          onPress={() => setIsSettingsOpen(true)}
          className={`p-2 -ml-2 rounded-full ${isDark ? 'active:bg-gray-700' : 'active:bg-gray-200'}`}
        >
          <Ionicons name="menu" size={24} color={isDark ? '#D1D5DB' : '#374151'} />
        </Pressable>
      </View>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={pageThemes[routes[index].name]?.title ?? routes[index].name}
        className="flex-1 self-stretch justify-center items-center"
      >
        {routes.map((r, i) => (
          <MovingTitle key={r.key} name={r.name} index={i} offsets={offsets} />
        ))}
      </View>
      <View className="w-10 items-end">{rightAction}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    position: 'absolute',
    width: '100%',
    textAlign: 'center',
    fontStyle: 'italic',
    letterSpacing: 1,
    textShadowColor: 'rgba(0,0,0,0.08)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});
