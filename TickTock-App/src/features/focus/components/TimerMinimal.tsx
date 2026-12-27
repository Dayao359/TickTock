import { useTranslation } from '@/shared/i18n';
import { View, Text, Pressable, type GestureResponderEvent } from 'react-native';
import { useUIStore } from '@/state/ui/useUIStore';
import TimerDigits from './TimerDigits';

interface TimerMinimalProps {
  phase?: string;
  caption?: string;
  progress: number;
  timeLeft: number;
  status: 'idle' | 'running' | 'paused';
  onEditTime?: (event: GestureResponderEvent) => void;
}

export default function TimerMinimal({
  phase, caption, progress,
  timeLeft,
  status,
  onEditTime,
}: TimerMinimalProps) {
  const tr = useTranslation();
  const isDark = useUIStore((s) => s.isDark);

  return (
    <View className="w-full h-full items-center justify-center px-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status === 'idle' && onEditTime ? tr('设置专注时长') : undefined}
        disabled={status !== 'idle' || !onEditTime} onPress={onEditTime}
        className="items-center w-full"
      >
        <Text style={{ fontSize: 13, fontWeight: '500', textAlign: 'center', color: isDark ? '#ffab72' : '#bd4307', marginBottom: 4 }}>{phase}</Text>
        <TimerDigits seconds={timeLeft} fontSize={64} color={isDark ? '#F3F4F6' : '#1F2937'} />

        {/* Progress bar */}
        <View
          className="w-full max-w-64 h-2 rounded-full mt-6"
          style={{ backgroundColor: isDark ? '#374151' : '#F3F4F6' }}
        >
          <View className="h-2 bg-orange-600 rounded-full" style={{ width: `${progress}%` }} />
        </View>

        <Text
          className="text-sm font-medium mt-4"
          style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}
        >
          {caption}
        </Text>
      </Pressable>
    </View>
  );
}
