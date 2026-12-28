import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DetailHeader } from '@/shared/components/navigation/SwipeableTabPager';
import {
  View,
  Text,
  Pressable,
  type ScrollView,
  BackHandler,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from '@/shared/i18n';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { analyze, localDay, stamp, rate, type Period, type Range } from '../analysis';
import { useStatistics } from '../useStatistics';
import { Note, Metrics, Segments, SheetTitle, ui, usePalette } from '../components';
import { Heatmap, HabitTable } from '../Heatmap';
import { HabitDetail } from '../HabitDetail';
import { Trends } from '../Trends';
import { Calendar } from '../Calendar';

const periods = [
  ['today', '今日'],
  ['week', '每周'],
  ['month', '每月'],
  ['custom', '自定义'],
] as const;
const titles = { tasks: '任务分析', focus: '专注分析', habits: '习惯分析', home: '统计' };
type Page = keyof typeof titles;
export default function StatsScreen() {
  const tr = useTranslation(),
    c = usePalette();
  const [period, setPeriod] = useState<Period>('week');
  const [custom, setCustom] = useState<Range>(() => ({ from: localDay(), to: localDay() }));
  const stats = useStatistics(period, custom);
  const { tasks, sessions, range, habits, today } = stats;
  const report = useMemo(() => analyze(tasks, sessions ?? [], range), [tasks, sessions, range]);
  const [habitId, setHabitId] = useState<string>();
  const item =
    habits.find((i) => i.card.id === habitId) ??
    habits.find((i) => !i.card.completedAt) ??
    habits[0];
  const [calendar, setCalendar] = useState<{ day?: number; key: number; open: boolean }>({
    key: 0,
    open: false,
  });
  const [choosing, setChoosing] = useState(false);
  const [page, setPage] = useState<Page>('home');
  const header = useContext(DetailHeader);
  const scroll = useRef<ScrollView>(null);
  // Commit the pager title and the report in the same press event. Focus effects
  // run after the new content has already been painted on slower devices.
  const back = useCallback(() => {
    header(null);
    setPage('home');
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [header]);
  const show = useCallback(
    (p: Page) => {
      if (p === 'home') return back();
      header({ tab: 'stats', title: titles[p], back });
      setPage(p);
      scroll.current?.scrollTo({ y: 0, animated: false });
    },
    [back, header],
  );
  useEffect(() => () => header(null), [header]);
  useFocusEffect(
    useCallback(() => {
      if (page === 'home') return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        back();
        return true;
      });
      return () => sub.remove();
    }, [page, back]),
  );
  const openCalendar = useCallback(
    (day?: number) => setCalendar((prev) => ({ key: prev.key + 1, day, open: true })),
    [],
  );
  const chooseHabit = useCallback(() => setChoosing(true), []);
  const close = () => setCalendar((prev) => ({ ...prev, open: false }));
  const totals = habits.reduce(
    (sum, h) => {
      const r = h.within(range);
      sum.hits += r.hits;
      sum.eligible += r.eligible;
      return sum;
    },
    { hits: 0, eligible: 0 },
  );
  const percent = rate(totals.hits, totals.eligible);
  const unit = (n: string | number, label: string) => (
    <>
      {n}
      <Text style={{ fontSize: 13, fontWeight: '500' }}> {tr(label)}</Text>
    </>
  );
  const minutes = Math.floor(report.seconds / 60);
  const time =
    report.seconds > 0 && minutes === 0 ? (
      unit(report.seconds, '秒')
    ) : (
      <>
        {minutes >= 60 && unit(Math.floor(minutes / 60), '时')}
        {unit(minutes >= 60 ? String(minutes % 60).padStart(2, '0') : minutes, '分')}
      </>
    );
  const home = page === 'home';
  const changePeriod = (p: Period) => {
    if (p === 'custom') openCalendar();
    else setPeriod(p);
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <EdgeScrollView
        edgeColor={c.page}
        showsVerticalScrollIndicator={false}
        ref={scroll}
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 6, paddingBottom: 126 }}
        refreshControl={
          <RefreshControl
            refreshing={stats.refreshing}
            onRefresh={stats.refresh}
            colors={[c.accent]}
          />
        }
      >
        <Segments items={periods} value={period} select={changePeriod} />
        {period === 'custom' && (
          <Pressable style={[ui.row, ui.center, { minHeight: 38 }]} onPress={() => openCalendar()}>
            <Note color={c.accent}>
              {stamp(range.from).replaceAll('-', '.')} – {stamp(range.to).replaceAll('-', '.')} ·{' '}
              {tr('{0} 天', range.to - range.from + 1)}
            </Note>
            <Ionicons name="chevron-down" size={13} color={c.accent} />
          </Pressable>
        )}
        {stats.failed && (
          <Pressable style={[ui.button, { marginTop: 16 }]} onPress={stats.refresh}>
            <Note color={c.accent}>{tr('统计加载失败，点击重试')}</Note>
          </Pressable>
        )}
        {stats.loading ? (
          !stats.failed && <ActivityIndicator style={{ marginTop: 54 }} color={c.accent} />
        ) : (
          <View style={{ gap: 10, marginTop: 8 }}>
            {home && (
              <>
                <Metrics
                  large
                  range={range}
                  items={[
                    [unit(report.done, '项'), tr('完成任务'), c.task, () => show('tasks')],
                    [time, tr('专注时长'), c.focus, () => show('focus')],
                    [
                      percent == null ? '—' : unit(percent, '%'),
                      tr('习惯达标率'),
                      c.good,
                      item ? () => show('habits') : undefined,
                    ],
                  ]}
                />
                <Heatmap
                  item={item}
                  today={today}
                  choose={item ? chooseHabit : undefined}
                  calendar={openCalendar}
                />
              </>
            )}
            {page !== 'habits' && (
              <Trends key={page} report={report} range={range} page={page} open={show} />
            )}
            {home && (
              <HabitTable
                items={habits}
                period={period}
                range={range}
                open={(id) => {
                  setHabitId(id);
                  show('habits');
                }}
              />
            )}
            {page === 'habits' &&
              (item ? (
                <HabitDetail
                  key={item.card.id}
                  item={item}
                  items={habits}
                  change={setHabitId}
                  range={range}
                  calendar={openCalendar}
                  busy={stats.busy}
                  undo={() => stats.undo(item.card)}
                />
              ) : (
                <Note>{tr('还没有打卡卡片')}</Note>
              ))}
          </View>
        )}
      </EdgeScrollView>
      <BottomSheet isOpen={choosing} onClose={() => setChoosing(false)}>
        <SheetTitle title={tr('选择习惯')} close={() => setChoosing(false)} />
        {habits.map(({ card }) => (
          <Pressable
            key={card.id}
            style={[ui.row, { minHeight: 49, gap: 10 }]}
            onPress={() => {
              setHabitId(card.id);
              setChoosing(false);
            }}
          >
            <Ionicons name={card.icon} size={20} color={card.color} />
            <Text style={{ color: c.ink, flex: 1 }}>{card.name}</Text>
            {item?.card.id === card.id && <Ionicons name="checkmark" size={20} color={c.accent} />}
          </Pressable>
        ))}
      </BottomSheet>
      {calendar.key > 0 && (
        <Calendar
          key={calendar.key}
          open={calendar.open}
          today={calendar.day != null && item ? item.today : today}
          initial={calendar.day == null ? range : { from: calendar.day, to: calendar.day }}
          habit={calendar.day == null ? undefined : item}
          close={close}
          onApply={(r) => {
            setCustom(r);
            setPeriod('custom');
            close();
          }}
        />
      )}
    </View>
  );
}
