import { useTranslation } from '@/shared/i18n';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { View, Text, Pressable, type GestureResponderEvent } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useUIStore } from '@/state/ui/useUIStore';
import TimerDigits from './TimerDigits';

interface TimerCircleProps {
  phase?: string;
  caption?: string;
  progress: number; // 0-100
  timeLeft: number; // seconds
  status: 'idle' | 'running' | 'paused';
  onEditTime?: (event: GestureResponderEvent) => void;
}

const SIZE = 180;
const STROKE_WIDTH = 8;
const RADIUS = (SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export default function TimerCircle({ phase, caption, progress, timeLeft, status, onEditTime }: TimerCircleProps) {
  const tr = useTranslation();
  const isDark = useUIStore((s) => s.isDark);

  const strokeDashoffset = CIRCUMFERENCE * (1 - progress / 100);

  return (
    <View className="w-full h-full items-center justify-center">
      <Svg width={SIZE} height={SIZE} style={{ transform: [{ rotate: '-90deg' }] }}>
        {/* Background circle */}
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          stroke={isDark ? '#374151' : '#E5E7EB'}
          strokeWidth={STROKE_WIDTH}
          fill="none"
        />
        {/* Progress circle */}
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          stroke={pageThemes.focus.color}
          strokeWidth={STROKE_WIDTH}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={strokeDashoffset}
        />
      </Svg>

      {/* Center content */}
      <View className="absolute items-center" style={{ width: SIZE - 2 * STROKE_WIDTH - 8, maxWidth: '100%' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={status === 'idle' && onEditTime ? tr('设置专注时长') : undefined}
          disabled={status !== 'idle' || !onEditTime} onPress={onEditTime}
          className="self-stretch items-center"
        >
          <Text style={{ fontSize: 13, fontWeight: '500', textAlign: 'center', color: isDark ? '#ffab72' : '#bd4307', marginBottom: 4 }}>{phase}</Text>
          <TimerDigits seconds={timeLeft} fontSize={38} color={isDark ? '#F3F4F6' : '#1F2937'} />
          <Text
            className="text-sm font-medium mt-1"
            style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}
          >
            {caption}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
