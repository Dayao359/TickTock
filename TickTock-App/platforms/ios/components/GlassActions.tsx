import { useTranslation } from '@/shared/i18n';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { BlurView } from 'expo-blur';
import { impactAsync, ImpactFeedbackStyle, selectionAsync } from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { GlassActionsHandle, GlassActionsProps } from '@/shared/components/ui/glassActionTypes';
import { hitCapsule, positionCapsule, type Cell, type Point } from './capsuleLayout';

const menuIcons = {
  plus: 'add-outline', clock: 'time-outline', check: 'checkmark-outline', grid: 'grid-outline', sort: 'swap-vertical-outline',
  pencil: 'pencil-outline', list: 'list-outline', undo: 'arrow-undo-outline', trash: 'trash-outline',
} as const;
type Tracker = Required<Pick<GlassActionsHandle, 'track'>>;

export function GlassActions<K extends string>({ ref, ...props }: GlassActionsProps<K>) {
  const [anchor, setAnchor] = useState<Point | null>(null);
  const tracker = useRef<Tracker>(null);
  useImperativeHandle(ref, () => ({
    open(x, y) {
      if (!props.items.length) return;
      void impactAsync(ImpactFeedbackStyle.Medium).catch(() => {});
      setAnchor({ x, y });
    },
    track(phase, x, y) { tracker.current?.track(phase, x, y); },
  }), [props.items.length]);
  if (!anchor) return null;
  return <Capsule {...props} anchor={anchor} tracker={tracker} dismiss={() => setAnchor(null)} />;
}

function Capsule<K extends string>({ anchor, items, dark, onAction, dismiss, tracker }:
  Omit<GlassActionsProps<K>, 'ref'> & { anchor: Point; dismiss: () => void; tracker: Ref<Tracker> }) {
  const tr = useTranslation();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const cells = useRef<(Cell | undefined)[]>([]);
  const active = useRef(-1);
  const originEntered = useRef(false);
  const closing = useRef(false);
  const progress = useRef(new Animated.Value(0)).current;
  const plateX = useRef(new Animated.Value(0)).current;
  const plateWidth = useRef(new Animated.Value(0)).current;
  const [plateVisible, setPlateVisible] = useState(false);
  const position = positionCapsule(anchor, size, window, insets);
  const rowHeight = Math.max(44, 34 * Math.min(window.fontScale, 1.35));
  const ready = size.width > 0;
  useEffect(() => {
    if (!ready || closing.current) return;
    const animation = Animated.spring(progress, {
      toValue: 1, damping: 21, stiffness: 290, mass: 0.8, useNativeDriver: true,
    });
    if (reducedMotion) progress.setValue(1);
    else animation.start();
    return () => animation.stop();
  }, [progress, ready, reducedMotion]);

  function close(index = -1) {
    if (closing.current) return;
    closing.current = true;
    const action = items[index];
    const finish = () => {
      dismiss();
      if (action && !action.disabled) onAction(action.id);
    };
    if (reducedMotion) { finish(); return; }
    Animated.timing(progress, { toValue: 0, duration: 135, useNativeDriver: true })
      .start(({ finished }) => { if (finished) finish(); });
  }
  function highlight(index: number) {
    const previous = active.current;
    if (previous === index) return;
    active.current = index;
    const cell = cells.current[index];
    setPlateVisible(!!cell);
    if (!cell) return;
    if (previous >= 0) void selectionAsync().catch(() => {});
    if (previous < 0 || reducedMotion) {
      plateX.setValue(cell.x);
      plateWidth.setValue(cell.width);
    } else {
      Animated.parallel([
        Animated.timing(plateX, { toValue: cell.x, duration: 95, useNativeDriver: false }),
        Animated.timing(plateWidth, { toValue: cell.width, duration: 95, useNativeDriver: false }),
      ]).start();
    }
  }
  function hit(x: number, y: number, hover: boolean) {
    const enabledCells = items.map((item, i) => item.disabled ? undefined : cells.current[i]);
    return hitCapsule({ x: x - position.x, y: y - position.y }, size, enabledCells, hover);
  }
  function release(x: number, y: number) {
    const index = hit(x, y, false);
    if (index >= 0) close(index);
    else highlight(-1);
  }
  useImperativeHandle(tracker, () => ({
    track(phase, x, y) {
      if (!ready || closing.current) return;
      if (phase === 'move') {
        if (hit(x, y, false) >= 0) originEntered.current = true;
        if (originEntered.current) highlight(hit(x, y, true));
      } else {
        if (phase === 'end' && originEntered.current) release(x, y);
        else highlight(-1);
        originEntered.current = false;
      }
    },
  }));

  const fromAnchor = (start: number, end: number) => progress.interpolate({
    inputRange: [0, 1], outputRange: [start, end],
  });
  return <FullWindowOverlay unstable_accessibilityContainerViewIsModal>
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={() => close()}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityLabel={tr("关闭菜单")} accessibilityRole="button"
        onPress={() => close()} />
      <Animated.View
        onLayout={({ nativeEvent: { layout } }) => {
          setSize(prev => prev.width === layout.width && prev.height === layout.height
            ? prev : { width: layout.width, height: layout.height });
        }}
        style={[styles.shadow, {
          left: 0, top: 0, maxWidth: window.width - insets.left - insets.right - 32,
          backgroundColor: dark ? 'rgba(30,30,32,0.88)' : 'rgba(255,255,255,0.90)',
          opacity: ready ? progress : 0,
          transform: [
            { translateX: reducedMotion ? position.x : fromAnchor(anchor.x - size.width / 2, position.x) },
            { translateY: reducedMotion ? position.y : fromAnchor(anchor.y - size.height / 2, position.y) },
            { scale: reducedMotion ? 1 : progress.interpolate({ inputRange: [0, 1], outputRange: [0.16, 1] }) },
          ],
        }]}>
        <View style={styles.capsule}
          onStartShouldSetResponder={() => true}
          onResponderGrant={({ nativeEvent: e }) => highlight(hit(e.pageX, e.pageY, true))}
          onResponderMove={({ nativeEvent: e }) => highlight(hit(e.pageX, e.pageY, true))}
          onResponderRelease={({ nativeEvent: e }) => release(e.pageX, e.pageY)}
          onResponderTerminate={() => highlight(-1)}>
          <BlurView pointerEvents="none" style={StyleSheet.absoluteFill}
            tint={dark ? 'systemMaterialDark' : 'systemMaterialLight'} intensity={90} />
          <View pointerEvents="none" style={[styles.rim, {
            borderColor: dark ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.75)',
          }]} />
          {plateVisible && <Animated.View pointerEvents="none" style={{
            position: 'absolute', left: plateX, top: 5, height: rowHeight, width: plateWidth, borderRadius: rowHeight / 2,
            backgroundColor: dark ? 'rgba(255,255,255,0.16)' : 'rgba(60,60,67,0.12)',
          }} />}
          {items.map((item, i) => {
            const color = item.destructive ? (dark ? '#FF5254' : '#DC1E30') : (dark ? '#FAFAFA' : '#151518');
            const icon = menuIcons[item.icon as keyof typeof menuIcons];
            return <View key={item.id} accessible accessibilityRole="button" accessibilityLabel={item.title}
              accessibilityState={{ disabled: !!item.disabled }} onAccessibilityTap={() => { if (!item.disabled) close(i); }}
              onLayout={({ nativeEvent: { layout } }) => { cells.current[i] = layout; }}
              style={[styles.cell, { height: rowHeight, opacity: item.disabled ? 0.38 : 1 }]}>
              {icon && <Ionicons name={icon} size={18} color={color} />}
              <Text numberOfLines={1} maxFontSizeMultiplier={1.35} style={[styles.label, { color }]}>{item.title}</Text>
            </View>;
          })}
        </View>
      </Animated.View>
    </View>
  </FullWindowOverlay>;
}

const styles = StyleSheet.create({
  shadow: { position: 'absolute', borderRadius: 50, shadowColor: '#101827',
    shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.19, shadowRadius: 9 },
  capsule: { flexDirection: 'row', padding: 5, borderRadius: 50, overflow: 'hidden' },
  rim: { ...StyleSheet.absoluteFillObject, borderWidth: StyleSheet.hairlineWidth, borderRadius: 50 },
  cell: { paddingHorizontal: 14, flexShrink: 1, flexDirection: 'row', gap: 6,
    alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, flexShrink: 1 },
});
