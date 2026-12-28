import { forwardRef, useId, useMemo } from 'react';
import {
  Animated, StyleSheet, useAnimatedValue, View,
  type ColorValue, type ScrollView, type ScrollViewProps,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

const depth = 12;

type Props = ScrollViewProps & {
  edgeColor: ColorValue;
  edgeRadius?: number;
};

// The fade belongs to the viewport, not the content. Keep the native scroll ref,
// measurement and offsets intact, including on screens with pull-to-refresh.
const EdgeScrollView = forwardRef<ScrollView, Props>(function EdgeScrollView({
  edgeColor, edgeRadius = 0, onScroll, scrollEventThrottle = 16, style, ...props
}, ref) {
  const offset = useAnimatedValue(0);
  const id = 'edge' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const trackScroll = useMemo(() => Animated.event(
    [{ nativeEvent: { contentOffset: { y: offset } } }],
    { useNativeDriver: true, listener: onScroll },
  ), [offset, onScroll]);
  const opacity = useMemo(() => offset.interpolate({
    inputRange: [0, depth], outputRange: [0, 1], extrapolate: 'clamp',
  }), [offset]);
  const frame = StyleSheet.flatten(style);
  return <>
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.anchor, { width: frame?.width ?? '100%', maxWidth: frame?.maxWidth }]}>
      <Animated.View style={[styles.mask, {
        opacity, height: Math.max(depth, edgeRadius * 2),
        borderTopLeftRadius: edgeRadius, borderTopRightRadius: edgeRadius,
      }]}>
        <Svg width="100%" height={depth}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={edgeColor} />
              <Stop offset="1" stopColor={edgeColor} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height={depth} fill={`url(#${id})`} />
        </Svg>
      </Animated.View>
    </View>
    <Animated.ScrollView {...props} ref={ref} style={style} showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}
      onScroll={trackScroll} scrollEventThrottle={scrollEventThrottle} />
  </>;
});

export default EdgeScrollView;

const styles = StyleSheet.create({
  anchor: { height: 0, zIndex: 1, overflow: 'visible' },
  mask: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
});
