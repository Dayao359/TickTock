import React, { useState, useEffect, useRef } from 'react';
import { View, Text, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type ToastType = 'info' | 'success' | 'error' | 'warning';
type ToastOptions = { position?: 'top' | 'bottom'; duration?: number };

interface ToastMessage {
  id: number;
  text: string;
  type: ToastType;
  position: 'top' | 'bottom';
}

const TOAST_CONFIG: Record<ToastType, { bg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  info: { bg: '#3B82F6', icon: 'information-circle' },
  success: { bg: '#22C55E', icon: 'checkmark-circle' },
  error: { bg: '#EF4444', icon: 'alert-circle' },
  warning: { bg: '#F59E0B', icon: 'warning' },
};

let globalShowToast: ((text: string, type?: ToastType, options?: ToastOptions) => void) | null = null;

export function showToast(text: string, type: ToastType = 'info', options?: ToastOptions) {
  globalShowToast?.(text, type, options);
}

// Native modals have a separate window. Share the current messages and dismissal handlers.
const OverlayContext = React.createContext<React.ReactNode>(null);
export function ToastOverlay() {
  return React.useContext(OverlayContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const nextId = useRef(0);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    globalShowToast = (text: string, type: ToastType = 'info', options: ToastOptions = {}) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev, { id, text, type, position: options.position ?? 'top' }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, options.duration ?? 3000);
    };
    return () => {
      globalShowToast = null;
    };
  }, []);

  const overlay = (['top', 'bottom'] as const).map(position => <View key={position}
        className="absolute left-4 right-4 z-50"
        style={position === 'top' ? { top: insets.top + 8 } : { bottom: insets.bottom + 12 }}
        pointerEvents="box-none"
      >
        {toasts.filter(t => t.position === position).map((toast) => (
          <ToastItem
            key={toast.id}
            toast={toast}
            onDismiss={() => setToasts((p) => p.filter((t) => t.id !== toast.id))}
          />
        ))}
      </View>);
  return (
    <OverlayContext.Provider value={overlay}>
      <View className="flex-1">
        {children}
        {overlay}
      </View>
    </OverlayContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }) {
  const progress = useSharedValue(0);
  const config = TOAST_CONFIG[toast.type];

  useEffect(() => {
    progress.value = withTiming(1, { duration: 250 });
  }, [progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (toast.position === 'top' ? -20 : 20) * (1 - progress.value) }],
    opacity: progress.value,
  }));

  return (
    <Animated.View style={[{ marginBottom: 8 }, animatedStyle]}>
      <Pressable
        onPress={onDismiss}
        className="flex-row items-center px-4 py-3 rounded-2xl"
        style={{
          backgroundColor: config.bg,
          elevation: 4,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.15,
          shadowRadius: 4,
        }}
      >
        <Ionicons name={config.icon} size={20} color="#fff" />
        <Text className="ml-2 text-white text-sm font-medium flex-1" numberOfLines={toast.position === 'bottom' ? undefined : 2}>
          {toast.text}
        </Text>
        <Ionicons name="close" size={16} color="#fff" style={{ marginLeft: 8 }} />
      </Pressable>
    </Animated.View>
  );
}
