import { useTranslation } from '@/shared/i18n';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { View, Pressable, type GestureResponderEvent } from 'react-native';
import { useUIStore } from '@/state/ui/useUIStore';
import TimerDigits from './TimerDigits';

interface TimerDotsProps {
  progress: number;
  timeLeft: number;
  status: 'idle' | 'running' | 'paused';
  onEditTime?: (event: GestureResponderEvent) => void;
}

const TOTAL_DOTS = 60;
const COLS = 10;

export default function TimerDots({ progress, timeLeft, status, onEditTime }: TimerDotsProps) {
  const tr = useTranslation();
  const isDark = useUIStore((s) => s.isDark);

  const activeDots = Math.round((progress / 100) * TOTAL_DOTS);

  return (
    <View className="w-full h-full items-center justify-center px-3">
      {/* Dot grid */}
      <View className="flex-row flex-wrap justify-center gap-2 mb-4" style={{ width: COLS * 12 }}>
        {Array.from({ length: TOTAL_DOTS }).map((_, i) => (
          <View
            key={i}
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: i < activeDots ? pageThemes.focus.color : isDark ? '#374151' : '#E5E7EB' }}
          />
        ))}
      </View>

      {/* Time */}
      <Pressable
        className="self-stretch"
        accessibilityRole="button"
        accessibilityLabel={status === 'idle' ? tr('设置专注时长') : undefined}
        disabled={status !== 'idle'} onPress={onEditTime}
      >
        <TimerDigits seconds={timeLeft} fontSize={32} color={isDark ? '#F3F4F6' : '#1F2937'} />
      </Pressable>
    </View>
  );
}
