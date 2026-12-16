import React from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useKeyboardOverlap } from '@/shared/hooks/useKeyboardOverlap';

interface KeyboardSafeScrollViewProps extends ScrollViewProps {
  containerStyle?: StyleProp<ViewStyle>;
  extraBottomPadding?: number;
  keyboardVerticalOffset?: number;
  androidWindowResizes?: boolean;
  scrollRef?: React.RefObject<ScrollView | null>;
}

export default function KeyboardSafeScrollView({
  children,
  containerStyle,
  contentContainerStyle,
  extraBottomPadding = 24,
  keyboardVerticalOffset = 0,
  androidWindowResizes = false,
  keyboardDismissMode,
  keyboardShouldPersistTaps,
  scrollRef,
  style,
  ...props
}: KeyboardSafeScrollViewProps) {
  const insets = useSafeAreaInsets();
  const keyboardOverlap = useKeyboardOverlap();
  const androidKeyboardPadding = Platform.OS === 'android' ? 0 : keyboardOverlap;
  const bottomPadding =
    Math.max(insets.bottom + extraBottomPadding, extraBottomPadding) + androidKeyboardPadding;

  return (
    <KeyboardAvoidingView
      enabled={Platform.OS !== 'android' || !androidWindowResizes}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={keyboardVerticalOffset}
      style={[{ flex: 1 }, containerStyle]}
    >
      <ScrollView
        {...props}
        ref={scrollRef}
        style={[{ flex: 1 }, style]}
        contentContainerStyle={[
          { flexGrow: 1 },
          contentContainerStyle,
          { paddingBottom: bottomPadding },
        ]}
        keyboardDismissMode={
          keyboardDismissMode ?? (Platform.OS === 'ios' ? 'interactive' : 'on-drag')
        }
        keyboardShouldPersistTaps={keyboardShouldPersistTaps ?? 'handled'}
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
