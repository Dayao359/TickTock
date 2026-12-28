import { useTranslation } from '@/shared/i18n';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { useScrollMemory, useViewState } from '@/shared/lib/workspaceResume';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { useState, useCallback, useMemo } from 'react';
import { AppState, View, Text, Pressable, RefreshControl, useWindowDimensions } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { hourglassSections, SectionPager } from '@/shared/components/navigation/SectionPager';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { TimerAddButton, countdownCreateBoundary, type TimerOrigin } from '../components/TimerEditor';
import CountdownCard from '@/features/countdown/components/CountdownCard';
import { deleteCountdown, refreshCountdowns, useCountdownEvents } from '../countdownEvents';
import { showToast } from '@/shared/components/ui/Toast';
import type { AnnualDate, CountdownEvent } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { habitBoundary } from '../habits';
import HabitCards from '../components/HabitCards';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { CountdownEditor, type CountdownInitial } from './NewCountdown';
import { currentDay, occurrence } from '../annualDate';

export default function CountdownScreen() {
  const tr = useTranslation();
  const router = useRouter();
  const { editor, editId, title, date, color } = useLocalSearchParams<CountdownInitial & { editor?: string }>();
  const isDark = useUIStore((s) => s.isDark);
  const backgroundColor = isDark ? '#111827' : '#F9FAFB';
  const account = useAuthStore((s) => s.user?.email);
  const section = useViewState(s => s.section);
  const { width } = useWindowDimensions();
  const memory = useScrollMemory('countdowns');
  const stored = useCountdownEvents(s => s.events);
  const [today, setToday] = useState(currentDay);
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refreshDay = () => {
      clearTimeout(timer);
      setToday(currentDay());
      const now = new Date();
      timer = setTimeout(refreshDay, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 100);
    };
    refreshDay();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refreshDay(); });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, []));
  const events = useMemo(() => (stored ?? []).map(event => ({ event, next: occurrence(event, today) }))
    .sort((a, b) => a.next.day.localeCompare(b.next.day) || a.next.time.localeCompare(b.next.time)), [stored, today]);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState<TimerOrigin>();
  const [dialog, setDialog] = useState<{ source?: TimerOrigin; initial?: CountdownInitial & { annual?: AnnualDate | null } }>();

  useFocusEffect(useCallback(() => {
    if (editor !== 'open') return;
    useViewState.setState({ section: '倒计时' });
    setDialog({ initial: { editId, title, date, color } });
    router.setParams({ editor: undefined, editId: undefined, title: undefined, date: undefined, color: undefined });
  }, [editor, editId, title, date, color, router]));

  const loadEvents = useCallback(async () => {
    try {
      await refreshCountdowns();
    } catch {
      // silently fail
    }
  }, []);

  useFocusEffect(useCallback(() => { void loadEvents(); }, [loadEvents]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadEvents();
    setRefreshing(false);
  }, [loadEvents]);

  const handleDelete = (event: CountdownEvent) => showDialog(tr("确认删除"), tr("确定要删除倒计时「{0}」吗？", event.title), [
    { text: tr("取消"), style: 'cancel' },
    { text: tr("删除"), style: 'destructive', onPress: async () => {
      try { await deleteCountdown(event.id); }
      catch { showToast(tr("删除失败，请重试"), 'error'); }
    } },
  ]);

  return (
    <View className="flex-1" style={{ backgroundColor }}>
      <View style={{ flexDirection: 'row', marginHorizontal: 16, marginTop: 6, marginBottom: 4, padding: 3, borderRadius: 18, backgroundColor: isDark ? '#1F2937' : '#EDEFF0' }}>
        {hourglassSections.map((value) => <Pressable key={value} accessibilityRole="tab"
          accessibilityState={{ selected: section === value }} onPress={() => useViewState.setState({ section: value })}
          style={{ flex: 1, alignItems: 'center', borderRadius: 15, paddingVertical: 8, backgroundColor: value === section ? pageThemes.countdown.color : 'transparent' }}>
          <Text style={{ fontWeight: value === section ? '600' : '400', color: value === section ? '#FFFFFF' : isDark ? '#E5E7EB' : '#374151' }}>{tr(value)}</Text>
        </Pressable>)}
      </View>
      <SectionPager tab="countdown">
        <View style={{ width }} accessibilityElementsHidden={section !== '打卡'}
          importantForAccessibility={section === '打卡' ? 'auto' : 'no-hide-descendants'}
          pointerEvents={section === '打卡' ? 'auto' : 'none'}>
          <HabitCards key={account} edgeColor={backgroundColor} creating={creating} closeCreate={() => setCreating(undefined)} />
        </View>
        <View style={{ width }} accessibilityElementsHidden={section !== '倒计时'}
          importantForAccessibility={section === '倒计时' ? 'auto' : 'no-hide-descendants'}
          pointerEvents={section === '倒计时' ? 'auto' : 'none'}>
          <EdgeScrollView edgeColor={backgroundColor} {...memory} showsVerticalScrollIndicator={false}
            className="flex-1"
            contentContainerStyle={{ paddingBottom: 106 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          >
            {events.length === 0 ? (
              <View className="flex-1 items-center justify-center pt-40">
                <Ionicons name="hourglass-outline" size={56} color="#9CA3AF" />
                <Text className="text-gray-400 text-base mt-4">{tr("暂无倒计时事件")}</Text>
              </View>
            ) : (
              <View className="px-4 pt-4" style={{ gap: 10 }}>
                {events.map(({ event, next }) => (
                  <CountdownCard
                    key={event.id}
                    countdown={event}
                    next={next}
                    onDelete={() => handleDelete(event)}
                    onEdit={source => setDialog({ source, initial: {
                      editId: event.id, title: event.title, date: event.targetDate, color: event.color, annual: event.annual,
                    } })}
                  />
                ))}
              </View>
            )}
          </EdgeScrollView>
        </View>
      </SectionPager>
      <TimerAddButton id={section === '打卡' ? habitBoundary('new') : countdownCreateBoundary}
        label={section === '打卡' ? tr('添加打卡卡片') : tr('添加倒计时')}
        onPress={source => section === '打卡' ? setCreating(source) : setDialog({ source })} />
      {dialog && <CountdownEditor {...dialog} close={() => setDialog(undefined)} />}

    </View>
  );
}
