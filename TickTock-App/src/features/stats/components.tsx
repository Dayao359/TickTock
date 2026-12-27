import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { View, Text, Pressable, StyleSheet, type ViewStyle } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
} from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useUIStore } from '@/state/ui/useUIStore';
import { t, useTranslation } from '@/shared/i18n';
import { stamp, type Range } from './analysis';

// Never fade the elevated panel itself: Android draws its shadow separately.
export function useDataTransition(range?: Range) {
  const reduced = useReducedMotion();
  const opacity = useSharedValue(1);
  const key = range && range.from + ':' + range.to;
  const previous = useRef(key);
  useLayoutEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    if (reduced) return;
    opacity.value = 0.65;
    opacity.value = withTiming(1, { duration: 160 });
  }, [key, opacity, reduced]);
  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}

export function usePalette() {
  const dark = useUIStore((s) => s.isDark);
  return dark
    ? {
        dark,
        page: '#111827',
        paper: '#1f2937',
        ink: '#f3f4f6',
        dim: '#b0bccc',
        quiet: '#304054',
        line: '#394658',
        accent: '#64d7e6',
        task: '#86bbff',
        focus: '#ffaa70',
        good: '#67deaf',
      }
    : {
        dark,
        page: '#f9fafb',
        paper: '#ffffff',
        ink: '#1f2937',
        dim: '#607080',
        quiet: '#ebeff2',
        line: '#e5eaf0',
        accent: '#087f98',
        task: '#2673d1',
        focus: '#ce580e',
        good: '#23805e',
      };
}
export const ui = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  spread: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  center: { alignItems: 'center', justifyContent: 'center' },
  shade: {
    shadowColor: '#16263e',
    shadowOpacity: 0.09,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  card: { padding: 13, borderRadius: 12 },
  heading: { fontSize: 15, fontWeight: '700' },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 43,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 5,
  },
  small: { fontSize: 12 },
});
export const pct = (n: number | null) => (n == null ? '—' : n + '%');
export const short = (n: number) => stamp(n).slice(5).replace('-', '/');
export const dayNames = () => ['一', '二', '三', '四', '五', '六', '日'].map((x) => t(x));
export function duration(seconds: number) {
  if (seconds > 0 && seconds < 60) return t('{0}秒', Math.floor(seconds));
  const m = Math.floor(seconds / 60);
  return m >= 60
    ? t('{0}时{1}分', Math.floor(m / 60), String(m % 60).padStart(2, '0'))
    : t('{0}分', m);
}
export function Panel({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = usePalette();
  return <View style={[ui.card, ui.shade, { backgroundColor: c.paper }, style]}>{children}</View>;
}
export function Heading({ children }: { children: ReactNode }) {
  const c = usePalette();
  return (
    <Text
      style={[ui.heading, { color: c.ink, flexShrink: 1 }]}
      numberOfLines={1}
      adjustsFontSizeToFit
    >
      {children}
    </Text>
  );
}
export function Note({ children, color }: { children: ReactNode; color?: string }) {
  const c = usePalette();
  return <Text style={{ fontSize: 12, flexShrink: 1, color: color ?? c.dim }}>{children}</Text>;
}
export function Segments<T extends string>({
  items,
  value,
  select,
}: {
  items: readonly (readonly [T, string])[];
  value: T;
  select: (k: T) => void;
}) {
  const c = usePalette(),
    tr = useTranslation();
  const index = items.findIndex(([k]) => k === value);
  const [width, setWidth] = useState(0);
  const pos = useSharedValue(index);
  useEffect(() => {
    pos.value = withTiming(index, { duration: 200 });
  }, [pos, index]);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: (pos.value * width) / items.length }],
  }));
  return (
    <View style={{ backgroundColor: c.quiet, borderRadius: 16, padding: 4 }}>
      <View style={{ flexDirection: 'row' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <Animated.View
          style={[
            ui.shade,
            {
              position: 'absolute',
              top: 0,
              bottom: 0,
              width: width / items.length,
              backgroundColor: c.paper,
              borderRadius: 12,
            },
            slide,
          ]}
        />
        {items.map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: key === value }}
            onPress={() => select(key)}
            style={[ui.row, ui.center, { flex: 1, minHeight: 36, gap: 3 }]}
          >
            {key === 'custom' && (
              <Ionicons
                name="calendar-outline"
                size={14}
                color={value === key ? c.accent : c.dim}
              />
            )}
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                flexShrink: 1,
                fontSize: 14,
                color: key === value ? c.accent : c.dim,
                fontWeight: key === value ? '700' : '500',
              }}
            >
              {tr(label)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
export function Metrics({
  items,
  large = false,
  range,
}: {
  items: [ReactNode, string, string?, (() => void)?][];
  large?: boolean;
  range?: Range;
}) {
  const c = usePalette();
  const transition = useDataTransition(range);
  return (
    <View style={[ui.row, { paddingVertical: large ? 4 : 2, gap: 0 }]}>
      {items.map(([value, label, color, onPress], i) => (
        <Pressable
          key={label}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : undefined}
          onPress={onPress}
          style={[
            ui.center,
            {
              flex: i === 1 ? 1.26 : 1,
              paddingHorizontal: 3,
              gap: 4,
              minHeight: 46,
              borderLeftWidth: i ? StyleSheet.hairlineWidth : 0,
              borderColor: c.line,
            },
          ]}
        >
          <Animated.Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              {
                fontSize: large ? 23 : 19,
                color: color ?? c.ink,
                fontWeight: '700',
                fontVariant: ['tabular-nums'],
              },
              transition,
            ]}
          >
            {value}
          </Animated.Text>
          <Text style={{ color: c.dim, fontSize: 12 }} numberOfLines={1} adjustsFontSizeToFit>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export function SheetTitle({ title, close }: { title: string; close: () => void }) {
  const c = usePalette();
  return (
    <View style={[ui.spread, { marginBottom: 8 }]}>
      <Heading>{title}</Heading>
      <Pressable
        accessibilityLabel={t('关闭')}
        style={[ui.center, { height: 38, width: 38 }]}
        onPress={close}
      >
        <Ionicons name="close" size={22} color={c.dim} />
      </Pressable>
    </View>
  );
}
