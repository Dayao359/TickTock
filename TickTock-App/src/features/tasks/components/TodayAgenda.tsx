import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { useTranslation } from '@/shared/i18n';
import { getTodayStr } from '@/shared/lib/taskUtils';
import type { Task } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { agendaOrder, pendingCount, type AgendaKey } from '../taskViews';
import { CompletionSlot } from './AgendaCompletion';

export function useLocalDay() {
  const [day, setDay] = useState(getTodayStr);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      setDay(getTodayStr());
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refresh, next.getTime() - now.getTime() + 50);
    };
    refresh();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => { clearTimeout(timer); listener.remove(); };
  }, []);
  return day;
}

const headings = {
  overdue: { label: '逾期', light: '#C6424A', dark: '#FF929D' },
  today: { label: '今天', light: '#2765DB', dark: '#8FB6FF' },
  future: { label: '未来', light: '#57698F', dark: '#AFBFE2' },
};

function AgendaIcon({ section, color }: { section: AgendaKey; color: string }) {
  return (
    <View style={[styles.icon, { backgroundColor: `${color}1A` }]}>
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color}
        strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round">
        {section === 'overdue' && (
          <Path d="M21.5 9A10 10 0 1 0 16 21.2 M12 6.5V12L15 14 M20 13V17 M20 21h.01" />
        )}
        {section === 'today' && (
          <>
            <Circle cx={12} cy={12} r={4} />
            <Path d="M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.4 1.4 M17.6 17.6L19 19 M5 19l1.4-1.4 M17.6 6.4L19 5" />
          </>
        )}
        {section === 'future' && (
          <>
            <Rect x={3} y={4} width={18} height={18} rx={3} />
            <Path d="M8 2v4 M16 2v4 M3 10h18 M8 14h.01 M12 14h.01 M16 14h.01 M8 18h.01 M12 18h.01 M16 18h.01" />
          </>
        )}
      </Svg>
    </View>
  );
}

function AgendaSection({ section, rows, searching, reveal, children }: {
  section: AgendaKey; rows: Task[]; searching: boolean; reveal: boolean; children: ReactNode;
}) {
  const tr = useTranslation();
  const count = pendingCount(rows);
  const removingHeader = !count && (searching || section !== 'today');
  const dark = useUIStore(s => s.isDark);
  const heading = headings[section];
  const tone = dark ? heading.dark : heading.light;
  const secondary = dark ? '#B1C0D1' : '#5D6B80';
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(searching || section !== 'future' || reveal);
  const [measured, setMeasured] = useState(false);
  const expanded = open || reveal;
  const progress = useSharedValue(open ? 1 : 0);
  const height = useSharedValue(0);
  useLayoutEffect(() => {
    if (reveal) setOpen(true);
    if (reduced || reveal) {
      progress.value = expanded ? 1 : 0;
      if (!expanded) setMeasured(false);
      return;
    }
    // The first layout of a newly mounted list must precede both animations.
    if (!measured) {
      if (!expanded) progress.value = 0;
      return;
    }
    // A finished close may already be queued on JS when the user reopens.
    let active = true;
    const finishClose = () => { if (active) setMeasured(false); };
    progress.value = withTiming(expanded ? 1 : 0, {
      duration: 250, easing: Easing.bezier(0.2, 0, 0.2, 1),
    }, finished => {
      if (finished && !expanded) scheduleOnRN(finishClose);
    });
    return () => { active = false; };
  }, [expanded, measured, progress, reduced, reveal]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${progress.value * 180}deg` }] }));
  // Clip opaque cards. Fading their parent exposes Android elevation shadows.
  const content = useAnimatedStyle(() => ({
    height: progress.value === 1 ? 'auto' : height.value * progress.value,
  }));
  // Measure independently of the zero-height clip, then restore normal flow
  // when open so completing a task still moves the following groups directly.
  const listPosition = useAnimatedStyle(() => ({
    position: progress.value === 1 ? 'relative' as const : 'absolute' as const,
  }));
  return (
    <View>
      <CompletionSlot leaving={removingHeader}>
        <Pressable accessibilityRole={count ? 'button' : 'header'}
          accessibilityLabel={count ? `${tr(heading.label)} ${count}` : tr('今天没有待办任务')}
          accessibilityState={count ? { expanded } : undefined}
          disabled={!count} onPress={() => setOpen(value => !value)}
          style={styles.heading} android_ripple={{ color: `${tone}12` }}>
          <AgendaIcon section={section} color={tone} />
          <Text style={[styles.title, { color: dark ? '#EEF3FC' : '#1D283A' }]}>{tr(heading.label)}</Text>
          <Text style={[styles.number, { color: secondary }]}>{count}</Text>
          <Animated.View style={[styles.arrow, chevron]}>
            {count > 0 && <Ionicons name="chevron-down" color={secondary} size={16} />}
          </Animated.View>
        </Pressable>
      </CompletionSlot>
      <Animated.View collapsable={false} pointerEvents={expanded ? 'auto' : 'none'}
        importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!expanded} style={[styles.clip, content]}>
        <Animated.View collapsable={false} style={[styles.rows, listPosition]} onLayout={event => {
          const nextHeight = event.nativeEvent.layout.height;
          height.value = nextHeight;
          if (expanded && !measured && nextHeight > 0) setMeasured(true);
        }}>
          {(expanded || measured) && children}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

export default function TodayAgenda({ sections, searching, revealId, onRevealed, scroll, renderTask, release }: {
  sections: Record<AgendaKey, Task[]>; searching: boolean; revealId?: string; onRevealed: () => void;
  scroll: React.RefObject<ScrollView | null>; renderTask: (task: Task) => ReactNode;
  release: (id: string) => void;
}) {
  const root = useRef<View>(null);
  const target = useRef<View>(null);
  // Measure the actual row, since an earlier group or a long list of future tasks can push it off screen.
  const revealRow = () => {
    if (!target.current || !root.current) return;
    target.current.measureLayout(root.current, (_, y) => {
      scroll.current?.scrollTo({ y: Math.max(0, y - 48), animated: true });
      onRevealed();
    }, onRevealed);
  };
  return (
    <View ref={root} collapsable={false} style={{ paddingHorizontal: 16 }}>
      {agendaOrder.map(section => {
        const rows = sections[section];
        if (!rows.length && (searching || section !== 'today')) return null;
        return (
          <AgendaSection key={section + searching} section={section} rows={rows} searching={searching}
            reveal={!!revealId && rows.some(row => row.id === revealId)}>
            {rows.map(task => (
              <CompletionSlot key={task.id} id={task.id} leaving={task.completed} release={release}>
                {task.id === revealId ? (
                  <View ref={target} onLayout={revealRow} collapsable={false}>{renderTask(task)}</View>
                ) : renderTask(task)}
              </CompletionSlot>
            ))}
          </AgendaSection>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 3, borderRadius: 11, overflow: 'hidden' },
  icon: { width: 26, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 15, fontWeight: '600' },
  number: { fontSize: 13, fontWeight: '500', fontVariant: ['tabular-nums'] },
  arrow: { width: 16, alignItems: 'center' },
  clip: { overflow: 'hidden', marginHorizontal: -12 },
  rows: { top: 0, left: 0, right: 0, paddingHorizontal: 12, flexShrink: 0 },
});
