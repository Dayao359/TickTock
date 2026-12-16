import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { View, Pressable } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useUIStore } from '@/state/ui/useUIStore';
import { useKeyboardOverlap } from '@/shared/hooks/useKeyboardOverlap';
import { TabSwipeBoundary } from '@/shared/components/navigation/SwipeableTabPager';

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode;
  aboveTabBar?: boolean;
}

export default function BottomSheet({
  isOpen,
  onClose,
  children,
  aboveTabBar = true,
}: BottomSheetProps) {
  const progress = useSharedValue(0);
  const [height, setHeight] = useState(0);
  const measured = height > 0;
  const [isMounted, setIsMounted] = useState(isOpen);
  const openRef = useRef(isOpen);
  const isDark = useUIStore((s) => s.isDark);
  const insets = useSafeAreaInsets();
  const keyboardOverlap = useKeyboardOverlap();
  const keyboardLift = keyboardOverlap > 0 ? keyboardOverlap : 0;
  const paddingBottom = keyboardOverlap > 0 || !aboveTabBar ? Math.max(insets.bottom, 8) : 112;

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
      duration: isOpen ? 250 : 180, easing: isOpen ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
    }, finished => { if (finished && !isOpen) scheduleOnRN(finishClose); });
    return () => cancelAnimation(progress);
  }, [isOpen, measured, progress, finishClose]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    pointerEvents: isOpen ? ('auto' as const) : ('none' as const),
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: measured ? 1 : 0,
    transform: [{ translateY: (height + keyboardLift) * (1 - progress.value) }],
  }));

  if (!isMounted && !isOpen) return null;

  return (
    <TabSwipeBoundary>
      <View className="absolute inset-0 z-[60]" pointerEvents={isOpen ? 'auto' : 'none'}>
        <Animated.View className="absolute inset-0" style={overlayStyle}>
          <BlurView intensity={20} tint="dark" style={{ flex: 1 }}>
            <Pressable className="flex-1" onPress={onClose} />
          </BlurView>
        </Animated.View>

        <Animated.View
          onLayout={event => setHeight(event.nativeEvent.layout.height)}
          className="absolute left-0 right-0 rounded-3xl overflow-hidden px-4 pt-4"
          style={[
            sheetStyle,
            {
              bottom: keyboardLift,
              backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
              borderTopWidth: 1,
              borderTopColor: isDark ? '#374151' : '#E5E7EB',
              paddingBottom,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: -8 },
              shadowOpacity: isDark ? 0.3 : 0.1,
              shadowRadius: 24,
              elevation: 16,
            },
          ]}
        >
          {children}
        </Animated.View>
      </View>
    </TabSwipeBoundary>
  );
}
