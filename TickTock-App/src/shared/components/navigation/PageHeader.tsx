import { useTranslation } from '@/shared/i18n';
import type { ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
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
import { titleOpacity } from './titleOpacity';

interface Props {
  routes: readonly { key: string; name: string }[];
  index: number;
  offsets: SharedValue<number[]>;
  rightAction?: ReactNode;
  detail?: { title: string; back: () => void };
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
      opacity: titleOpacity(offsets.value, index),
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

export default function PageHeader({ routes, index, offsets, rightAction, detail }: Props) {
  const tr = useTranslation();
  const insets = useSafeAreaInsets();
  const setIsSettingsOpen = useUIStore((s) => s.setIsSettingsOpen);
  const isDark = useUIStore((s) => s.isDark);
  const sideWidth = routes[index].name === 'tasks' ? 56 : 40;
  return (
    <View
      className="px-4 pb-2 flex-row items-center"
      style={{ paddingTop: insets.top + 4, backgroundColor: isDark ? '#111827' : '#F9FAFB' }}
    >
      <View style={{ width: sideWidth, alignItems: 'flex-start' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={detail ? tr('返回') : tr("打开侧边栏")}
          onPress={detail ? detail.back : () => setIsSettingsOpen(true)}
          android_ripple={{ color: isDark ? '#374151' : '#e5e7eb', borderless: false }}
          style={{ width: 44, height: 40, marginLeft: -10, borderRadius: 20,
            alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
        >
          <Ionicons name={detail ? 'chevron-back' : 'menu'} size={24} color={isDark ? '#D1D5DB' : '#374151'} />
        </Pressable>
      </View>
      <View
        accessible
        accessibilityRole="header"
        accessibilityLabel={detail ? tr(detail.title) : pageThemes[routes[index].name]?.title ?? routes[index].name}
        className="flex-1 self-stretch justify-center items-center"
      >
        {detail ? (
          <Animated.Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '700', color: isDark ? '#F3F4F6' : '#1F2937' }}>
            {tr(detail.title)}
          </Animated.Text>
        ) : routes.map((r, i) => (
          <MovingTitle key={r.key} name={r.name} index={i} offsets={offsets} />
        ))}
      </View>
      <View style={{ width: sideWidth, alignItems: 'flex-end' }}>{rightAction}</View>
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
