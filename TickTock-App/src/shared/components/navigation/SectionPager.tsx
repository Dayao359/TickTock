import { createContext, useContext, type ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { taskStartLabels, type TaskStart } from '@/state/ui/useUIStore';

export const taskSections = Object.keys(taskStartLabels) as TaskStart[];
export const hourglassSections = ['打卡', '倒计时'] as const;
type Positions = { tasks: SharedValue<number>; countdown: SharedValue<number> };
export const SectionPositions = createContext<Positions | null>(null);

export function useSectionPosition(tab: keyof Positions) {
  const positions = useContext(SectionPositions);
  if (!positions) throw new Error('SectionPager requires the workspace tab pager');
  return positions[tab];
}

export function SectionPager({ tab, children }: { tab: keyof Positions; children: ReactNode }) {
  const position = useSectionPosition(tab);
  const { width } = useWindowDimensions();
  const count = tab === 'tasks' ? taskSections.length : hourglassSections.length;
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -position.value * width }] }));
  return (
    <View style={{ flex: 1, overflow: 'hidden' }}>
      <Animated.View style={[{ flex: 1, flexDirection: 'row', width: count * width }, style]}>
        {children}
      </Animated.View>
    </View>
  );
}
