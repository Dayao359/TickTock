import { useState, useEffect } from 'react';
import { AppState, View, Text, Pressable } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { statsApi } from '@/features/stats/api/statsApi';
import { onWorkspaceRefresh } from '@/state/workspace/live';
import { useTaskFocus } from '../taskFocus';
import { modes, labels, type Mode } from '../focusModes';
import { useFocusClock } from '../focusClock';

const icons = { pomodoro: 'nutrition-outline', stopwatch: 'stopwatch-outline', countdown: 'hourglass-outline' } as const;

function ModeButton({ item, active, disabled, onPress, compact }: {
  item: Mode; active: boolean; disabled: boolean; onPress: () => void; compact: boolean;
}) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const reduced = useReducedMotion();
  const highlight = useSharedValue(Number(active));
  const muted = dark ? '#b1bbca' : '#697382';
  const accent = dark ? '#ffab72' : '#bd4307';
  useEffect(() => {
    highlight.value = reduced ? Number(active) : withTiming(Number(active), { duration: 200 });
  }, [active, highlight, reduced]);
  const textStyle = useAnimatedStyle(() => ({
    color: interpolateColor(highlight.value, [0, 1], [muted, accent]),
  }));
  const iconStyle = useAnimatedStyle(() => ({ opacity: highlight.value }));
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: active }}
    disabled={disabled} onPress={onPress}
    style={{ flex: 1, minHeight: compact ? 36 : 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
    <View accessible={false} importantForAccessibility="no-hide-descendants">
      <Ionicons name={icons[item]} color={muted} size={16} />
      <Animated.View style={[{ position: 'absolute' }, iconStyle]}>
        <Ionicons name={icons[item]} color={accent} size={16} />
      </Animated.View>
    </View>
    <Animated.Text numberOfLines={1} adjustsFontSizeToFit style={[{ flexShrink: 1, fontWeight: active ? '700' : '500' }, textStyle]}>
      {tr(labels[item])}
    </Animated.Text>
  </Pressable>;
}

export function FocusModes({ mode, choose, compact }: { compact: boolean; mode: Mode; choose: (next: Mode) => void }) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const reduced = useReducedMotion();
  const index = modes.indexOf(mode);
  const position = useSharedValue(index);
  const [trackWidth, setTrackWidth] = useState(0);
  useEffect(() => {
    position.value = reduced ? index : withTiming(index, { duration: 220 });
  }, [index, position, reduced]);
  const indicator = useAnimatedStyle(() => ({
    transform: [{ translateX: position.value * trackWidth / modes.length }],
  }));
  const owner = useFocusClock(s => s.owner);
  const ready = useFocusClock(s => s.ready);
  const revision = useTaskFocus(s => s.revision);
  const [today, setToday] = useState<number | null>(null);
  useEffect(() => {
    if (!owner || !ready) { setToday(null); return; }
    let version = 0;
    async function refresh() {
      const request = ++version;
      try {
        const { data } = await statsApi.getStats(true);
        if (request === version) setToday(data.focus?.todayMinutes ?? data.charts?.dailyFocus?.slice(-1)[0]?.minutes ?? 0);
      } catch { /* Timing remains available offline. */ }
    }
    void refresh();
    const off = onWorkspaceRefresh(['focus-sessions'], refresh);
    const subscription = AppState.addEventListener('change', next => { if (next === 'active') void refresh(); });
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const rollover = setTimeout(() => { void refresh(); }, midnight.getTime() - Date.now() + 500);
    return () => { version++; off(); subscription.remove(); clearTimeout(rollover); };
  }, [owner, ready, revision]);
  return <View style={{ paddingHorizontal: 24, paddingTop: compact ? 0 : 4 }}>
    <Text style={{ textAlign: 'right', color: dark ? '#cbd5e1' : '#64748b', fontSize: 12, marginBottom: compact ? 4 : 8 }}>
      {tr('今日专注 {0} 分钟', today ?? '—')}
    </Text>
    <View style={{ padding: 4, borderRadius: 16, backgroundColor: dark ? '#293547' : '#eaedf1' }}>
      <View style={{ flexDirection: 'row' }} onLayout={event => setTrackWidth(event.nativeEvent.layout.width)}>
        <Animated.View pointerEvents="none" style={[{
          position: 'absolute', top: 0, bottom: 0, width: trackWidth / modes.length,
          borderRadius: 12, backgroundColor: dark ? '#1f2937' : '#fff',
        }, indicator]} />
        {modes.map(item => <ModeButton key={item} item={item} active={item === mode} disabled={!ready}
          compact={compact} onPress={() => choose(item)} />)}
      </View>
    </View>
  </View>;
}
