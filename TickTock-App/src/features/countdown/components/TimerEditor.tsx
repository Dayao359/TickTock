import { useTranslation } from '@/shared/i18n';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutRectangle } from 'react-native';
import Animated, { cancelAnimation, clamp, Easing, useDerivedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import KeyboardSafeScrollView from '@/shared/components/ui/KeyboardSafeScrollView';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import EditorExpansion from '@/shared/components/ui/EditorExpansion';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import { floatingMotion } from '@/shared/components/ui/floatingMotion';
import Ionicons from '@expo/vector-icons/Ionicons';
import Transition from 'react-native-screen-transitions';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUIStore } from '@/state/ui/useUIStore';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { useSectionPosition } from '@/shared/components/navigation/SectionPager';
import { taskAddButtonPosition } from '@/features/tasks/taskLayout';

const light = {
  paper: '#FFFFFF',
  page: '#F8FAF9',
  text: '#20332F',
  muted: '#5B6B67',
  line: '#DCE5E1',
  field: '#F0F5F3',
  accent: pageThemes.countdown.color,
};
const dark = {
  paper: '#1F2937',
  page: '#111827',
  text: '#F1F5F4',
  muted: '#B2C2BB',
  line: '#394942',
  field: '#293933',
  accent: pageThemes.countdown.color,
};
export const useColors = () => useUIStore((s) => (s.isDark ? dark : light));

export type TimerOrigin = { x: number; y: number };

export function QuickTimerDialog({ title, close, editor, children, busy, source, saved, picker, header }: {
  title: string;
  header?: ReactNode;
  close: () => void;
  source?: TimerOrigin;
  saved: boolean;
  editor?: (back: () => void) => ReactNode;
  children: (expand: () => void, dismiss: () => void) => ReactNode;
  picker?: { content: ReactNode; cancel: () => void };
  busy?: boolean;
}) {
  const tr = useTranslation();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const host = useRef<View>(null);
  const card = useRef<View>(null);
  const [window, setWindow] = useState({ width: 0, height: 0 });
  const [origin, setOrigin] = useState<LayoutRectangle>();
  const [expanded, setExpanded] = useState(false);
  const { width } = useWindowDimensions();
  const height = Dimensions.get('screen').height;
  const progress = useSharedValue(0);
  const reduced = useReducedMotion();
  const closing = useRef(false);
  const closeRef = useRef(close);
  closeRef.current = close;
  const dx = source ? source.x - width / 2 : 0;
  const dy = source ? source.y - (height + insets.top - insets.bottom) / 2 : 0;
  const motion = useAnimatedStyle(() => floatingMotion(progress.value, reduced, dx, dy));
  const shade = useAnimatedStyle(() => ({ opacity: 0.38 * progress.value }));
  const finishClose = useCallback(() => closeRef.current(), []);
  const shrink = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    Keyboard.dismiss();
    progress.value = withTiming(0, { duration: reduced ? 0 : 180, easing: Easing.in(Easing.cubic) }, done => {
      if (done) scheduleOnRN(finishClose);
    });
  }, [finishClose, progress, reduced]);
  useEffect(() => () => cancelAnimation(progress), [progress]);
  useEffect(() => {
    if (saved && !expanded) shrink();
  }, [saved, expanded, shrink]);
  const open = () => {
    if (!closing.current) progress.value = withTiming(1, { duration: reduced ? 0 : 250, easing: Easing.bezier(0.2, 0, 0.2, 1) });
  };
  const back = () => { if (!busy) { Keyboard.dismiss(); setExpanded(false); } };
  const dismiss = () => {
    if (busy) return;
    if (picker) return picker.cancel();
    if (expanded) back();
    else shrink();
  };
  const expand = () => {
    if (!host.current || !card.current) return;
    Keyboard.dismiss();
    card.current.measureLayout(host.current, (x, y, width, height) => {
      setOrigin({ x, y, width, height });
      setExpanded(true);
    });
  };

  return <MotionModal transparent animationType="none" onShow={open} statusBarTranslucent navigationBarTranslucent
    onRequestClose={() => Keyboard.isVisible() ? Keyboard.dismiss() : dismiss()}>
    <View ref={host} collapsable={false} style={{ flex: 1 }} accessibilityViewIsModal
      onLayout={({ nativeEvent: { layout } }) => setWindow({ width: layout.width, height: layout.height })}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#050d12' }, shade]} />
      <Pressable accessible={false} onPress={dismiss} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'}
        pointerEvents={expanded ? 'none' : 'box-none'} importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'}
        style={{ flex: 1, paddingTop: insets.top + 12, paddingBottom: editor ? insets.bottom + 12 : 0,
          marginBottom: editor ? 0 : insets.bottom + 12, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center' }}>
        <Animated.View ref={card} collapsable={false} style={[{ width: '100%', maxWidth: 360, maxHeight: '100%', backgroundColor: c.paper, borderRadius: 24, elevation: 12 }, motion]}>
          {picker ? picker.content : <EdgeScrollView edgeColor={c.paper} edgeRadius={24} showsVerticalScrollIndicator={false}
            bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: editor ? 16 : 18, gap: editor ? 12 : 0 }}>
            {header}
            <View style={[s.sheetHead, !editor && { paddingVertical: 0 }]}>
              {editor ? <View style={{ width: 34, height: 34, borderRadius: 11, backgroundColor: c.field, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="checkmark" size={19} color={c.accent} />
              </View> : <Ionicons name="hourglass-outline" size={21} color={c.accent} />}
              <Text accessibilityRole="header" style={[s.heading, !editor && { fontSize: 18 }, { color: c.text, flex: 1, marginLeft: 10 }]}>{title}</Text>
              {!header && <Pressable accessibilityRole="button" accessibilityLabel={tr("取消")} disabled={busy} onPress={dismiss} style={s.close}>
                <Ionicons name="close" size={22} color={c.muted} />
              </Pressable>}
            </View>
            {children(expand, dismiss)}
          </EdgeScrollView>}
        </Animated.View>
      </KeyboardAvoidingView>
      {editor && origin && <EditorExpansion active={expanded && !saved} onCollapsed={saved ? shrink : undefined}
        origin={origin} window={window} background={c.paper}>{editor(back)}</EditorExpansion>}
    </View>
  </MotionModal>;
}

export function EditorPage({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const tr = useTranslation();
  const c = useColors();
  const inset = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: inset.top, backgroundColor: c.paper }}>
      <View
        style={[
          s.sheetHead,
          {
            paddingHorizontal: 12,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderColor: c.line,
          },
        ]}
      >
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={tr("返回")}
          style={s.close}
        >
          <Ionicons name="arrow-back" size={22} color={c.text} />
        </Pressable>
        <Text style={[s.heading, { color: c.text }]}>{title}</Text>
        <View style={s.close} />
      </View>
      <KeyboardSafeScrollView
        edgeColor={c.paper}
        keyboardDismissMode="none"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: inset.bottom + 24 }}
      >
        {children}
      </KeyboardSafeScrollView>
    </View>
  );
}

export const countdownCreateBoundary = 'countdown-create';

export function TimerAddButton({
  id,
  label,
  onPress,
}: {
  id: string;
  label: string;
  onPress: (origin: TimerOrigin) => void;
}) {
  const inset = useSafeAreaInsets();
  const c = useColors();
  const button = useRef<View>(null);
  const position = useSectionPosition('countdown');
  const reduced = useReducedMotion();
  const target = id === countdownCreateBoundary ? 1 : 0;
  const visibility = useDerivedValue(() => reduced ? 1 : clamp((Math.abs(position.value - 0.5) - 0.04) / 0.46, 0, 1));
  const buttonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: visibility.value }],
    opacity: clamp(visibility.value * 12, 0, 1),
    pointerEvents: Math.abs(position.value - target) < 0.01 ? 'auto' : 'none',
  }));
  const plusStyle = useAnimatedStyle(() => ({ opacity: clamp((visibility.value - 0.25) / 0.65, 0, 1) }));
  return (
    <Animated.View ref={button} collapsable={false}
      style={[{ position: 'absolute', width: 56, height: 56 }, taskAddButtonPosition(inset.bottom), buttonStyle]}
    >
      <Transition.Boundary key={id}
        id={id}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[
          { flex: 1, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
          { backgroundColor: c.accent },
        ]}
        onPress={() => button.current?.measureInWindow((x, y, w, h) => onPress({ x: x + w / 2, y: y + h / 2 }))}
      >
        <Animated.View style={plusStyle}><Ionicons name="add" size={28} color="#fff" /></Animated.View>
      </Transition.Boundary>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  heading: { fontSize: 20, fontWeight: '600', flexShrink: 1 },
});
