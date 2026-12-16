import { useTranslation } from '@/shared/i18n';
import { useRef } from 'react';
import { Platform, View } from 'react-native';
import { useUIStore } from '@/state/ui/useUIStore';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { GlassActions } from './GlassActions';
import type { GlassActionsHandle, GlassItem } from './glassActionTypes';

export { GlassActions };
export type { GlassActionsHandle, GlassItem } from './glassActionTypes';

export function useCardWiggle() {
  const tilt = useSharedValue(0);
  const feedback = useAnimatedStyle(() => ({ transform: [{ rotateZ: `${tilt.value}deg` }] }));
  const wiggle = () => {
    'worklet';
    tilt.value = withSequence(
      withTiming(-0.65, { duration: 45 }),
      withTiming(0.45, { duration: 60 }),
      withTiming(0, { duration: 70 }),
    );
  };
  return { feedback, wiggle };
}

export function ActionCard<K extends string>({ children, label, items, onPress, onAction, disabled = false, checked, tapMaxDistance = 10 }: {
  children: React.ReactNode; label: string; items: GlassItem<K>[]; onPress?: () => void; onAction: (action: K) => void;
  disabled?: boolean; checked?: boolean; tapMaxDistance?: number;
}) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const menu = useRef<GlassActionsHandle>(null);
  const card = useRef<View>(null);
  const { feedback, wiggle } = useCardWiggle();
  const tracking = useSharedValue(false);
  const track = (phase: 'move' | 'end' | 'cancel', x: number, y: number) => menu.current?.track?.(phase, x, y);
  const showActions = (x: number, y: number) => { if (!disabled) menu.current?.open(x, y); };
  const longPress = Gesture.LongPress()
    .enabled(!disabled)
    .minDuration(450)
    .maxDistance(10)
    .onStart((event) => {
      wiggle();
      tracking.value = true;
      scheduleOnRN(showActions, event.absoluteX, event.absoluteY);
    });
  if (Platform.OS === 'ios') {
    longPress.shouldCancelWhenOutside(false)
      .onTouchesMove(event => {
        const touch = event.changedTouches[0];
        if (tracking.value && touch) scheduleOnRN(track, 'move', touch.absoluteX, touch.absoluteY);
      })
      .onTouchesUp(event => {
        const touch = event.changedTouches[0];
        if (tracking.value && touch) scheduleOnRN(track, 'end', touch.absoluteX, touch.absoluteY);
        tracking.value = false;
      })
      .onTouchesCancelled(() => {
        if (tracking.value) scheduleOnRN(track, 'cancel', 0, 0);
        tracking.value = false;
      })
      .onBegin(() => { tracking.value = false; });
  }
  const tapAction = () => onPress?.();
  const tap = Gesture.Tap()
    .enabled(!disabled)
    .maxDuration(450)
    .maxDistance(tapMaxDistance)
    .onEnd((_event, success) => {
      if (success) scheduleOnRN(tapAction);
    });
  const openCentered = () => card.current?.measureInWindow((x,y,w,h) => showActions(x+w/2,y+h/2));
  return (
    <View ref={card} collapsable={false}>
      <GestureDetector gesture={Gesture.Exclusive(longPress, tap)}>
        <Animated.View
          style={feedback}
          collapsable={false}
          accessible
          accessibilityRole={checked === undefined ? 'button' : 'radio'}
          accessibilityState={{ checked, disabled }}
          accessibilityLabel={label}
          accessibilityActions={[{ name: 'activate' }, { name: 'longpress', label: tr("卡片操作") }]}
          onAccessibilityTap={disabled ? undefined : onPress ?? openCentered}
          onAccessibilityAction={({ nativeEvent }) => {
            if (disabled) return;
            if (nativeEvent.actionName === 'activate' && onPress) onPress();
            if (nativeEvent.actionName === 'longpress' || (nativeEvent.actionName === 'activate' && !onPress))
              card.current?.measureInWindow((x, y, w, h) => showActions(x + w / 2, y + h / 2));
          }}
        >
          {children}
        </Animated.View>
      </GestureDetector>
      <GlassActions ref={menu} items={items.map(item => ({ ...item, title: tr(item.title) }))} dark={dark} onAction={onAction} />
    </View>
  );
}
