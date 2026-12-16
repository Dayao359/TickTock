import { useTranslation } from '@/shared/i18n';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Keyboard,
  Platform,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  cancelAnimation,
  clamp,
  interpolate,
  Extrapolation,
  useReducedMotion,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { useTabBarInset } from 'react-native-liquid-tabs';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { controlFocusClock, useFocusClock } from '@/features/focus/focusClock';
import { secondsLeft } from '@/features/focus/timerState';
import { useTaskFocus } from '@/features/focus/taskFocus';
import { showToast } from '@/shared/components/ui/Toast';
import { workspaceGeneration } from '@/features/local/context';
import { useTabPan } from '@/shared/components/navigation/SwipeableTabPager';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import TimerCircle from '@/features/focus/components/TimerCircle';
import TimerMinimal from '@/features/focus/components/TimerMinimal';
import TimerDots from '@/features/focus/components/TimerDots';
import FocusDurationPicker from '@/features/focus/components/FocusDurationPicker';
import type { MenuAnchor } from '@/shared/components/ui/AnchoredMenu';
import { useUIStore } from '@/state/ui/useUIStore';

const timerViews = [TimerCircle, TimerMinimal, TimerDots];
const lastTimerView = timerViews.length - 1;
const dotSlotWidth = 24;

function dismissTimerKeyboard() {
  Keyboard.dismiss();
}

function AnimatedTimerPage({
  index,
  selected,
  position,
  width,
  children,
}: {
  index: number;
  selected: boolean;
  position: SharedValue<number>;
  width: number;
  children: React.ReactNode;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const inputRange = [index - 1, index, index + 1];
    const scale = interpolate(position.value, inputRange, [0.85, 1, 0.85], Extrapolation.CLAMP);
    const opacity = interpolate(position.value, inputRange, [0.62, 1, 0.62], Extrapolation.CLAMP);
    const rotateY = interpolate(position.value, inputRange, [22, 0, -22], Extrapolation.CLAMP);
    return {
      transform: [{ perspective: 800 }, { rotateY: `${rotateY}deg` }, { scale }],
      opacity,
    };
  });

  return (
    <Animated.View
      accessibilityElementsHidden={!selected}
      importantForAccessibility={selected ? 'auto' : 'no-hide-descendants'}
      pointerEvents={selected ? 'auto' : 'none'}
      style={[
        {
          width,
          alignItems: 'center',
          justifyContent: 'center',
        },
        animatedStyle,
      ]}
    >
      {children}
    </Animated.View>
  );
}

export default function FocusScreen() {
  const tr = useTranslation();
  const { height, width } = useWindowDimensions();
  const cardHeight = clamp(height - 382, 228, 300);
  const tabBarInset = useTabBarInset();
  const pinControls = Platform.OS === 'android';
  const reducedMotion = useReducedMotion();
  const tasks = useWorkspaceStore(s => s.tasks);
  const isDark = useUIStore((s) => s.isDark);
  const activeTasks = useMemo(() => tasks.filter(t => !t.deleted && !t.completed), [tasks]);

  const [duration, setDuration] = useState(25 * 60);
  const [durationAnchor, setDurationAnchor] = useState<MenuAnchor | null>(null);
  const timer = useFocusClock(s => s.timer);
  const completed = useFocusClock(s => s.completed);
  const ready = useFocusClock(s => s.ready);
  const [, setDisplayedSecond] = useState(0);
  const status: 'idle' | 'running' | 'paused' = timer?.status ?? 'idle';
  const timeLeft = timer ? secondsLeft(timer) : completed ? 0 : duration;
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [showTaskSheet, setShowTaskSheet] = useState(false);
  const [selectedTimer, setSelectedTimer] = useState(0);
  const request = useTaskFocus(s => s.request);

  useEffect(() => {
    if (!request || !ready || useTaskFocus.getState().request !== request) return;
    useTaskFocus.setState({ request: null });
    if (request.workspace !== workspaceGeneration) return;
    if (timer) {
      if (timer.taskId !== request.taskId) showToast(tr('请先结束当前专注'), 'info');
      return;
    }
    setSelectedTaskId(request.taskId);
    useFocusClock.setState({ completed: false });
  }, [request, ready, timer, tr]);

  useEffect(() => {
    if (!timer) return;
    setDuration(timer.duration);
    setSelectedTaskId(timer.taskId);
    if (timer.status !== 'running') return;
    const interval = setInterval(() => setDisplayedSecond(secondsLeft(timer)), 250);
    return () => clearInterval(interval);
  }, [timer]);

  const position = useSharedValue(0);
  const startPosition = useSharedValue(0);
  const destination = useSharedValue(0);
  const draggingTimer = useSharedValue(false);
  const tabPan = useTabPan();

  const selectTimer = useCallback((index: number) => {
    'worklet';
    draggingTimer.value = false;
    position.value = reducedMotion ? index : withSpring(index, {
      damping: 24, stiffness: 230, overshootClamping: true,
    });
    if (destination.value !== index) {
      destination.value = index;
      scheduleOnRN(setSelectedTimer, index);
    }
  }, [destination, draggingTimer, position, reducedMotion]);

  const timerPan = useMemo(() => {
    const pan = Gesture.Pan().activeOffsetX([-5, 5]).failOffsetY([-10, 10]).maxPointers(1)
      .onStart(() => {
        cancelAnimation(position);
        startPosition.value = position.value;
        draggingTimer.value = true;
        scheduleOnRN(dismissTimerKeyboard);
      })
      .onUpdate(({ translationX }) => {
        position.value = clamp(startPosition.value - translationX / width, 0, lastTimerView);
      })
      .onEnd(({ translationX, velocityX }, success) => {
        if (!success) return;
        const travel = -translationX / width;
        const momentum = clamp(-velocityX * 0.13 / width, -0.35, 0.35);
        const projected = startPosition.value + travel + (travel * momentum > 0 ? momentum : 0);
        const startIndex = Math.round(startPosition.value);
        selectTimer(clamp(Math.round(projected), Math.max(0, startIndex - 1), Math.min(lastTimerView, startIndex + 1)));
      })
      .onFinalize(() => {
        if (draggingTimer.value) selectTimer(destination.value);
      });
    return tabPan ? pan.blocksExternalGesture(tabPan) : pan;
  }, [destination, draggingTimer, position, selectTimer, startPosition, tabPan, width]);
  const pagesStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -position.value * width }] }));
  const activeDotStyle = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * dotSlotWidth }] }));

  const handleStart = () => { void controlFocusClock('start', duration, selectedTaskId); };
  const handlePause = () => { void controlFocusClock('pause', duration, selectedTaskId); };
  const handleStop = () => { void controlFocusClock('stop', duration, selectedTaskId); };

  const setDurationSeconds = (seconds: number) => {
    if (status !== 'idle') return;
    useFocusClock.setState({ completed: false });
    setDuration(seconds);
  };
  const openDuration = (event: GestureResponderEvent) => {
    event.currentTarget.measureInWindow((x, y, w, h) => {
      if (w && h) setDurationAnchor({ right: x + w / 2 + 114, top: y, bottom: y + h });
    });
  };

  const progress = duration > 0 ? ((duration - timeLeft) / duration) * 100 : 0;
  const selectedTask = tasks.find((t) => t.id === selectedTaskId);
  const timerProps = { progress, timeLeft, status, onEditTime: openDuration };
  const controls = (
    <View className="items-center mb-2">
      <View className="flex-row justify-center gap-6">
        {status === 'idle' && (
          <Pressable
            disabled={!ready}
            onPress={handleStart}
            accessibilityLabel={tr("开始专注")} accessibilityRole="button"
            className="w-16 h-16 rounded-full items-center justify-center"
            style={{
              backgroundColor: pageThemes.focus.color,
              shadowColor: pageThemes.focus.color,
              shadowOffset: { width: 0, height: 4 },
              shadowOpacity: 0.3,
              shadowRadius: 8,
              elevation: 6,
            }}
          >
            <Ionicons style={{ transform: [{ translateX: 2 }] }} name="play" size={28} color="#fff" />
          </Pressable>
        )}
        {status === 'running' && (
          <>
            <Pressable
              onPress={handlePause}
              accessibilityRole="button"
              accessibilityLabel={tr("暂停专注")}
              className="bg-amber-500 w-16 h-16 rounded-full items-center justify-center"
            >
              <Ionicons name="pause" size={28} color="#fff" />
            </Pressable>
            <Pressable
              onPress={handleStop}
              accessibilityRole="button"
              accessibilityLabel={tr("停止专注")}
              className="bg-red-500 w-16 h-16 rounded-full items-center justify-center"
            >
              <Ionicons name="stop" size={28} color="#fff" />
            </Pressable>
          </>
        )}
        {status === 'paused' && (
          <>
            <Pressable
              onPress={handleStart}
              accessibilityRole="button"
              accessibilityLabel={tr("继续专注")}
              style={{ backgroundColor: pageThemes.focus.color }} className="w-16 h-16 rounded-full items-center justify-center"
            >
              <Ionicons style={{ transform: [{ translateX: 2 }] }} name="play" size={28} color="#fff" />
            </Pressable>
            <Pressable
              onPress={handleStop}
              accessibilityRole="button"
              accessibilityLabel={tr("停止专注")}
              className="bg-red-500 w-16 h-16 rounded-full items-center justify-center"
            >
              <Ionicons name="stop" size={28} color="#fff" />
            </Pressable>
          </>
        )}
      </View>
    </View>
  );

  return (
    <View
      className="flex-1"
      style={{ backgroundColor: isDark ? '#111827' : '#F9FAFB' }}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: pinControls ? 8 : 96 + Math.min(58, Math.max(12, (height - 650) * 0.25)),
        }}
      >

      {/* Timer carousel — full width with 3D perspective */}
      <View className="flex-1 justify-center">
        <GestureDetector gesture={timerPan} touchAction="pan-y">
          <View collapsable={false} style={{ height: cardHeight + 20, overflow: 'hidden' }}>
            <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', height: '100%', width: width * timerViews.length }, pagesStyle]}>
              {timerViews.map((TimerView, index) => (
                <AnimatedTimerPage key={TimerView.name} index={index} selected={selectedTimer === index} position={position} width={width}>
                  <View
                    className="rounded-3xl items-center justify-center"
                    style={{
                      width: width - 64,
                      height: cardHeight,
                      backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 4 },
                      shadowOpacity: isDark ? 0.3 : 0.08,
                      shadowRadius: 16,
                      elevation: 6,
                    }}
                  >
                    <TimerView {...timerProps} />
                  </View>
                </AnimatedTimerPage>
              ))}
            </Animated.View>
          </View>
        </GestureDetector>

        {/* Dot indicators */}
        <View className="flex-row items-center self-center mt-2">
          {timerViews.map((TimerView, i) => (
            <Pressable key={TimerView.name} accessibilityRole="button" accessibilityLabel={tr('计时样式 {0}', i + 1)}
              accessibilityState={{ selected: selectedTimer === i }}
              hitSlop={{ top: 8, bottom: 8 }} onPress={() => { Keyboard.dismiss(); scheduleOnUI(selectTimer, i); }}
              style={{ width: dotSlotWidth, height: 20, alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: isDark ? '#4B5563' : '#D1D5DB' }} />
            </Pressable>
          ))}
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: (dotSlotWidth - 16) / 2, top: 6,
            width: 16, height: 8, borderRadius: 4, backgroundColor: pageThemes.focus.color }, activeDotStyle]} />
        </View>
      </View>

      <View style={{ alignSelf: 'center', width: '80%', maxWidth: 360, gap: 12 }}>
      {/* Duration presets */}
      {status === 'idle' && (
        <View className="flex-row flex-wrap items-center justify-center gap-2 mt-3">
          {[5, 10, 25, 45, 60].map((min) => {
            const isSelected = duration === min * 60;
            return (
              <Pressable
                key={min}
                onPress={() => setDurationSeconds(min * 60)}
                className="rounded-full px-3 py-1.5"
                style={{
                  backgroundColor: isSelected ? pageThemes.focus.color : isDark ? '#1F2937' : '#F3F4F6',
                }}
              >
                <Text
                  className="text-xs font-medium"
                  style={{ color: isSelected ? '#FFFFFF' : isDark ? '#9CA3AF' : '#6B7280' }}
                >
                  {min}min
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Task selector — below carousel */}
      <Pressable
        onPress={() => setShowTaskSheet(true)}
        disabled={status !== 'idle'}
        className="flex-row items-center px-4 py-3 rounded-xl"
        style={{
          backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 1 },
          shadowOpacity: isDark ? 0.2 : 0.05,
          shadowRadius: 4,
          elevation: 2,
        }}
      >
        <Ionicons name="document-text-outline" size={18} color={isDark ? '#9CA3AF' : '#6B7280'} />
        <Text
          className="ml-2 flex-1 text-sm"
          style={{ color: isDark ? '#9CA3AF' : '#6B7280' }}
          numberOfLines={1}
        >
          {selectedTask ? selectedTask.title : tr("选择关联任务（可选）")}
        </Text>
        {status === 'idle' && <Ionicons name="chevron-down" size={16} color={isDark ? '#6B7280' : '#9CA3AF'} />}
      </Pressable>

      {!pinControls && controls}
      </View>
      </ScrollView>
      {pinControls && <View style={{ paddingTop: 4, paddingBottom: tabBarInset }}>{controls}</View>}
      {durationAnchor && status === 'idle' &&
        <FocusDurationPicker anchor={durationAnchor} duration={duration}
          close={() => setDurationAnchor(null)} confirm={setDurationSeconds} />}
      {/* Task picker BottomSheet */}
      <BottomSheet isOpen={showTaskSheet} onClose={() => setShowTaskSheet(false)}>
        <Text
          className="text-lg font-semibold px-4 pt-4 pb-2"
          style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
        >
          {tr("选择任务")}
        </Text>
        <ScrollView style={{ maxHeight: 400 }}>
          <Pressable
            onPress={() => {
              setSelectedTaskId(null);
              setShowTaskSheet(false);
            }}
            className="px-4 py-3 border-b"
            style={{ borderColor: isDark ? '#374151' : '#F3F4F6' }}
          >
            <Text style={{ color: isDark ? '#9CA3AF' : '#6B7280' }}>{tr("不关联任务")}</Text>
          </Pressable>
          {activeTasks.map((task) => (
            <Pressable
              key={task.id}
              onPress={() => {
                setSelectedTaskId(task.id);
                setShowTaskSheet(false);
              }}
              className="px-4 py-3 border-b"
              style={{
                borderColor: isDark ? '#374151' : '#F3F4F6',
                backgroundColor:
                  selectedTaskId === task.id ? (isDark ? '#512E20' : '#FFF1E7') : 'transparent',
              }}
            >
              <Text
                style={{
                  color: selectedTaskId === task.id ? pageThemes.focus.color : isDark ? '#D1D5DB' : '#374151',
                }}
                numberOfLines={1}
              >
                {task.title}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}
