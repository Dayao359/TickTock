import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { View, Pressable, KeyboardAvoidingView, StyleSheet, useWindowDimensions } from 'react-native';
import EdgeScrollView from './EdgeScrollView';
import { floatingMotion } from './floatingMotion';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useReducedMotion,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUIStore } from '@/state/ui/useUIStore';
import { MotionModal } from './MotionWindow';
import { ToastOverlay } from './Toast';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  scrollable?: boolean;
  maxHeight?: number;
  footer?: React.ReactNode;
  /** Keep a tab-level sheet in its scene when pushing settings over it. */
  inline?: boolean;
  avoidKeyboard?: boolean;
  floatingFrom?: { x: number; y: number };
}

export default function BottomSheet({
  isOpen,
  onClose,
  children,
  scrollable = true,
  maxHeight,
  footer,
  inline = false,
  avoidKeyboard = true,
  floatingFrom,
}: BottomSheetProps) {
  const progress = useSharedValue(0);
  const [height, setHeight] = useState(0);
  const measured = height > 0;
  const [isMounted, setIsMounted] = useState(isOpen);
  const openRef = useRef(isOpen);
  const isDark = useUIStore((s) => s.isDark);
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const floating = !!floatingFrom;
  const dx = floatingFrom ? floatingFrom.x - window.width / 2 : 0;
  const dy = floatingFrom ? floatingFrom.y - (window.height + insets.top - insets.bottom) / 2 : 0;
  const reduced = useReducedMotion();

  const finishClose = useCallback(() => {
    if (openRef.current) return;
    setIsMounted(false);
    setHeight(0);
  }, []);
  useLayoutEffect(() => {
    openRef.current = isOpen;
    if (isOpen) setIsMounted(true);
    if (!measured) {
      if (!isOpen) finishClose();
      return;
    }
    progress.value = withTiming(isOpen ? 1 : 0, {
      duration: reduced ? 0 : isOpen ? 250 : 180,
      easing: !isOpen ? Easing.in(Easing.cubic) : floating ? Easing.bezier(0.2, 0, 0.2, 1) : Easing.out(Easing.cubic),
    }, finished => { if (finished && !isOpen) scheduleOnRN(finishClose); });
    return () => cancelAnimation(progress);
  }, [isOpen, measured, progress, finishClose, floating, reduced]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    pointerEvents: isOpen ? ('auto' as const) : ('none' as const),
  }));

  const sheetStyle = useAnimatedStyle(() => {
    if (floating) return floatingMotion(measured ? progress.value : 0, reduced, dx, dy);
    return { opacity: measured ? 1 : 0, transform: [{ translateY: height * (1 - progress.value) }] };
  });

  if (!isMounted && !isOpen) return null;

  const content = (
      <View style={inline ? StyleSheet.absoluteFill : { flex: 1 }} accessibilityViewIsModal={isOpen}
        pointerEvents={isOpen ? 'auto' : 'none'}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.32)' }, overlayStyle]}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessible={false} />
        </Animated.View>
        <KeyboardAvoidingView enabled={avoidKeyboard} behavior="padding" pointerEvents="box-none"
          style={{ flex: 1, justifyContent: floating ? 'center' : 'flex-end', paddingTop: insets.top + 12,
            paddingHorizontal: floating ? 18 : 0, marginBottom: floating ? insets.bottom + 12 : 0 }}>
          <Animated.View
            onLayout={event => setHeight(event.nativeEvent.layout.height)}
            style={[{
              flexShrink: 1,
              maxHeight,
              overflow: 'hidden',
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
              paddingHorizontal: 16,
              paddingTop: 16,
              paddingBottom: Math.max(12, insets.bottom),
            }, floating && { width: '100%', maxWidth: 360, alignSelf: 'center', borderRadius: 24,
              paddingTop: 12, paddingBottom: 16, elevation: 12 }, sheetStyle]}
          >
            {scrollable ? (
              <EdgeScrollView edgeColor={isDark ? '#1F2937' : '#FFFFFF'} style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
                {children}
              </EdgeScrollView>
            ) : children}
            {footer}
          </Animated.View>
        </KeyboardAvoidingView>
        <ToastOverlay />
      </View>
  );
  if (inline) return content;
  return <MotionModal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent
    onRequestClose={onClose}>{content}</MotionModal>;
}
