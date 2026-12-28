import { useTranslation } from '@/shared/i18n';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  Keyboard,
  Platform,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  FadeIn,
  FadeOut,
  FadeInDown,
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
import CycleSettings from '../components/CycleSettings';
import TaskPickerSheet from '../components/TaskPickerSheet';
import { FocusModes } from '../components/FocusSetup';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { labels, type Mode, type Preferences } from '../focusModes';
import { configureFocus, controlFocusClock, useFocusClock } from '@/features/focus/focusClock';
import { secondsLeft } from '@/features/focus/timerState';
import { useTaskFocus } from '@/features/focus/taskFocus';
import { showToast } from '@/shared/components/ui/Toast';
import { workspaceGeneration } from '@/features/local/context';
import { useTabPan } from '@/shared/components/navigation/SwipeableTabPager';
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
  const compact = Platform.OS === 'android' && height < 710;
  const cardHeight = compact ? clamp(height - 452, 196, 218) : clamp(height - 455, 218, 288);
  const tabBarInset = useTabBarInset();
  const pinControls = Platform.OS === 'android';
  const reducedMotion = useReducedMotion();
  const tasks = useWorkspaceStore(s => s.tasks);
  const isDark = useUIStore((s) => s.isDark);
  const backgroundColor = isDark ? '#111827' : '#F9FAFB';

  const options = useFocusClock(s => s.options);
  const [settings, setSettings] = useState(false);
  const [durationAnchor, setDurationAnchor] = useState<MenuAnchor | null>(null);
  const timer = useFocusClock(s => s.timer);
  const completed = useFocusClock(s => s.completed);
  const ready = useFocusClock(s => s.ready);
  const [, setDisplayedSecond] = useState(0);
  const mode = timer?.mode ?? options.mode;
  const cycle = timer?.cycle;
  const rest = !!cycle?.rest;
  const status = !timer || timer.status === 'ready' ? 'idle' : timer.status;
  const duration = timer?.duration ?? (mode === 'pomodoro' ? options.work * 60 : mode === 'countdown' ? options.countdown : 0);
  const timeLeft = timer ? secondsLeft(timer) : completed ? 0 : duration;
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [showTaskSheet, setShowTaskSheet] = useState(false);
  const [selectedTimer, setSelectedTimer] = useState(0);
  const request = useTaskFocus(s => s.request);

  useEffect(() => {
    if (!timer) return;
    setSelectedTaskId(timer.taskId);
    if (timer.status !== 'running') return;
    const interval = setInterval(() => setDisplayedSecond(secondsLeft(timer)), 250);
    return () => clearInterval(interval);
  }, [timer]);

  useEffect(() => {
    if (!request || !ready || useTaskFocus.getState().request !== request) return;
    useTaskFocus.setState({ request: null });
    if (request.workspace !== workspaceGeneration) return;
    if (timer && (timer.status !== 'ready' || timer.cycle?.rest)) {
      if (timer.taskId !== request.taskId) showToast(tr('请先结束当前专注'), 'info');
      return;
    }
    setSelectedTaskId(request.taskId);
    useFocusClock.setState({ completed: false });
  }, [request, ready, timer, tr]);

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
  const configure = (next: Preferences) => {
    if (!timer) configureFocus(next);
    else void controlFocusClock('switch', duration, selectedTaskId, next);
  };
  const confirmEnd = (next?: Mode) => {
    const target = next ? { ...options, mode: next } : undefined;
    if (target && status === 'idle' && !rest) return configure(target);
    const owner = useFocusClock.getState().owner;
    showDialog(next ? tr('切换到{0}？', tr(labels[next])) : tr('结束本次专注？'),
      rest ? tr('将退出本组番茄钟，已完成的专注会保留。') : tr('按实际专注时长记录，未满 1 分钟不计入统计。'), [
        { text: tr('取消'), style: 'cancel' },
        { text: next ? tr('结束并切换') : tr('结束专注'), style: 'destructive', onPress: () => {
          const state = useFocusClock.getState();
          if (state.owner !== owner || state.timer?.id !== timer?.id) return;
          if (target) configure(target);
          else void controlFocusClock('stop', duration, selectedTaskId);
        } },
      ]);
  };
  const handleStop = () => confirmEnd();
  const setDurationSeconds = (seconds: number) => {
    if (status === 'idle' && mode === 'countdown') configure({ ...options, countdown: seconds });
  };
  const openDuration = (event: GestureResponderEvent) => {
    if (mode === 'pomodoro') return setSettings(true);
    event.currentTarget.measureInWindow((x, y, w, h) => {
      if (w && h) setDurationAnchor({ right: x + w / 2 + 114, top: y, bottom: y + h });
    });
  };

  const progress = mode === 'stopwatch' ? (timeLeft % 60) / 60 * 100 : duration > 0 ? ((duration - timeLeft) / duration) * 100 : 0;
  const selectedTask = tasks.find((t) => t.id === selectedTaskId);
  const phase = rest ? tr(cycle?.round === cycle?.rounds ? '长休息' : '短休息')
    : mode === 'pomodoro' ? tr('第 {0} / {1} 轮', cycle?.round ?? 1, options.rounds)
    : mode === 'stopwatch' ? tr('已专注') : tr('倒计时');
  const caption = status === 'paused' ? tr('已暂停') : status === 'running' ? tr(rest ? '休息中' : '专注中...')
    : rest ? tr('准备休息') : completed ? tr('倒计时结束') : mode === 'stopwatch' ? tr('从零开始') : tr('准备开始');
  const timerProps = { phase, caption, progress, timeLeft, status, onEditTime: rest || mode === 'stopwatch' ? undefined : openDuration } as const;
  const controls = (
    <View className="items-center mb-2">
      <View className="flex-row justify-center gap-6">
        {status === 'idle' && (
          <Pressable
            disabled={!ready}
            onPress={handleStart}
            accessibilityLabel={tr(rest ? '开始休息' : '开始专注')} accessibilityRole="button"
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
              accessibilityLabel={tr(rest ? '暂停休息' : '暂停专注')}
              className="bg-amber-500 w-16 h-16 rounded-full items-center justify-center"
            >
              <Ionicons name="pause" size={28} color="#fff" />
            </Pressable>
            {!rest && <Pressable
              onPress={handleStop}
              accessibilityRole="button"
              accessibilityLabel={tr("停止专注")}
              className="bg-red-500 w-16 h-16 rounded-full items-center justify-center"
            >
              <Ionicons name="stop" size={28} color="#fff" />
            </Pressable>}
          </>
        )}
        {status === 'paused' && (
          <>
            <Pressable
              onPress={handleStart}
              accessibilityRole="button"
              accessibilityLabel={tr(rest ? '继续休息' : '继续专注')}
              style={{ backgroundColor: pageThemes.focus.color }} className="w-16 h-16 rounded-full items-center justify-center"
            >
              <Ionicons style={{ transform: [{ translateX: 2 }] }} name="play" size={28} color="#fff" />
            </Pressable>
            {!rest && <Pressable
              onPress={handleStop}
              accessibilityRole="button"
              accessibilityLabel={tr("停止专注")}
              className="bg-red-500 w-16 h-16 rounded-full items-center justify-center"
            >
              <Ionicons name="stop" size={28} color="#fff" />
            </Pressable>}
          </>
        )}
      </View>
    </View>
  );

  return (
    <View
      className="flex-1"
      style={{ backgroundColor }}
    >
      <EdgeScrollView
        edgeColor={backgroundColor}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: pinControls ? 8 : 96 + Math.min(58, Math.max(12, (height - 650) * 0.25)),
        }}
      >

      <FocusModes compact={compact} mode={mode} choose={next => { if (next !== mode) confirmEnd(next); }} />
      {/* Timer carousel — full width with 3D perspective */}
      <View className="flex-1 justify-center">
        <GestureDetector gesture={timerPan} touchAction="pan-y">
          <View collapsable={false} style={{ height: cardHeight + (compact ? 12 : 20), overflow: 'hidden' }}>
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
                    <Animated.View key={mode} style={{ width: '100%', height: '100%' }}
                      entering={reducedMotion ? undefined : FadeIn.delay(80).duration(140)}
                      exiting={reducedMotion ? undefined : FadeOut.duration(80)}>
                      <TimerView {...timerProps} />
                    </Animated.View>
                  </View>
                </AnimatedTimerPage>
              ))}
            </Animated.View>
          </View>
        </GestureDetector>

        {/* Dot indicators */}
        <View className="flex-row items-center self-center" style={{ marginTop: compact ? 0 : 8 }}>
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

      <View style={{ alignSelf: 'center', width: '87%', maxWidth: 360, gap: compact ? 4 : 10 }}>
      <Animated.View key={mode} style={{ minHeight: compact ? 36 : 42, justifyContent: 'center' }}
        entering={reducedMotion ? undefined : FadeInDown.delay(80).duration(140).withInitialValues({ transform: [{ translateY: 8 }] })}
        exiting={reducedMotion ? undefined : FadeOut.duration(80)}>
        {rest ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
            <Text style={{ color: isDark ? '#cbd5e1' : '#64748b', flexShrink: 1 }}>{tr('休息不计入专注')}</Text>
            <Pressable onPress={() => void controlFocusClock('skip', duration, selectedTaskId)} style={{ paddingVertical: compact ? 8 : 12 }}>
              <Text style={{ color: isDark ? '#ffab72' : '#bd4307' }}>{tr('跳过休息')}</Text>
            </Pressable>
          </View>
        ) : mode === 'pomodoro' ? (
          <Pressable accessibilityRole="button" disabled={status !== 'idle'} onPress={() => setSettings(true)}
            style={{ minHeight: compact ? 36 : 42, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}>
            <Text style={{ color: isDark ? '#cbd5e1' : '#64748b', flexShrink: 1 }}>
              {status === 'idle' ? tr('专注 {0} 分钟 · 短休 {1} 分钟', options.work, options.short)
                : tr('本轮结束后休息 {0} 分钟', cycle?.round === options.rounds ? options.long : options.short)}
            </Text>
            {status === 'idle' && <Ionicons name="options-outline" size={18} color={pageThemes.focus.color} />}
          </Pressable>
        ) : mode === 'stopwatch' ? (
          <Text style={{ color: isDark ? '#cbd5e1' : '#64748b', paddingVertical: compact ? 8 : 10, textAlign: 'center' }}>{tr('手动结束，累计实际时长')}</Text>
        ) : status === 'idle' && (
          <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {[5, 10, 25, 45, 60].map((min) => {
              const isSelected = duration === min * 60;
              return (
                <Pressable
                  key={min}
                  onPress={() => setDurationSeconds(min * 60)}
                  className="rounded-full py-2 items-center flex-1"
                  style={{
                    backgroundColor: isSelected ? pageThemes.focus.color : isDark ? '#1F2937' : '#F3F4F6',
                  }}
                >
                  <Text
                    className="text-xs font-medium" numberOfLines={1} adjustsFontSizeToFit
                    style={{ color: isSelected ? '#FFFFFF' : isDark ? '#9CA3AF' : '#6B7280' }}
                  >
                    {min}min
                  </Text>
                </Pressable>
              );
            })}
            <Pressable accessibilityRole="button" accessibilityLabel={tr('自定义倒计时')} onPress={openDuration}
              style={{ padding: 6 }}>
              <Ionicons name="add" size={20} color={pageThemes.focus.color} />
            </Pressable>
          </View>
        )}
      </Animated.View>

      {/* Task selector — below carousel */}
      <Pressable
        onPress={() => setShowTaskSheet(true)}
        disabled={status !== 'idle' || rest}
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
        {status === 'idle' && !rest && <Ionicons name="chevron-down" size={16} color={isDark ? '#6B7280' : '#9CA3AF'} />}
      </Pressable>

      {!pinControls && controls}
      </View>
      </EdgeScrollView>
      {pinControls && <View style={{ paddingTop: 4, paddingBottom: tabBarInset }}>{controls}</View>}
      {durationAnchor && status === 'idle' &&
        <FocusDurationPicker anchor={durationAnchor} duration={duration}
          close={() => setDurationAnchor(null)} confirm={setDurationSeconds} />}
      <CycleSettings options={options} open={settings} close={() => setSettings(false)} save={configure} />
      <TaskPickerSheet open={showTaskSheet} close={() => setShowTaskSheet(false)}
        selected={selectedTaskId} select={setSelectedTaskId} />
    </View>
  );
}
