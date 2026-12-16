import { t as tr, useTranslation } from '@/shared/i18n';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { onWorkspaceRefresh } from '@/state/workspace/live';
import { useState, useCallback, useRef } from 'react';
import { View, Text, ScrollView, Pressable, RefreshControl, ActivityIndicator, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { statsApi } from '@/features/stats/api/statsApi';
import { useUIStore } from '@/state/ui/useUIStore';

type Period = 'week' | 'month';
type DailyPoint = { date: string; value: number };

interface StatsData {
  totalTasks: number;
  completedTasks: number;
  totalFocusMinutes: number;
  completionRate: number;
  taskWeek?: DailyPoint[];
  taskMonth?: DailyPoint[];
  focusDays?: DailyPoint[];
  priorityDistribution?: { high: number; medium: number; low: number; none: number };
}

const SUMMARY_CARDS = [
  { key: 'totalTasks', label: '总任务数', icon: 'albums-outline' as const, color: '#3B82F6' },
  {
    key: 'completedTasks',
    label: '已完成',
    icon: 'checkmark-done-outline' as const,
    color: '#F59E0B',
  },
  { key: 'focusMinutes', label: '专注时长', icon: 'timer-outline' as const, color: '#10B981' },
  {
    key: 'completionRate',
    label: '完成率',
    icon: 'trending-up-outline' as const,
    color: '#8B5CF6',
  },
] as const;

const PRIORITY_CONFIG = [
  { key: 'high' as const, label: '高', color: '#EF4444' },
  { key: 'medium' as const, label: '中', color: '#F59E0B' },
  { key: 'low' as const, label: '低', color: '#3B82F6' },
  { key: 'none' as const, label: '无', color: '#9CA3AF' },
];

function formatMinutes(minutes: number): string {
  if (minutes >= 60) return tr("{0}小时", (minutes / 60).toFixed(1));
  return tr("{0}分钟", minutes);
}

function getCardValue(key: string, stats: StatsData): string {
  switch (key) {
    case 'totalTasks':
      return String(stats.totalTasks ?? 0);
    case 'completedTasks':
      return String(stats.completedTasks ?? 0);
    case 'focusMinutes':
      return formatMinutes(stats.totalFocusMinutes ?? 0);
    case 'completionRate':
      return `${stats.completionRate ?? 0}%`;
    default:
      return '0';
  }
}

function legacyTaskDays(values: number[], limit: number): DailyPoint[] {
  const today = new Date();
  return values.slice(-limit).map((value, i, visible) => {
    const day = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() - visible.length + 1 + i));
    return { date: day.toISOString().slice(0, 10), value };
  });
}

function ChartDates({ days, period, color }: { days: DailyPoint[]; period: Period; color: string }) {
  const tr = useTranslation();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const weekDays = [tr("日"), tr("一"), tr("二"), tr("三"), tr("四"), tr("五"), tr("六")];
  const count = period === 'week'
    ? days.length
    : Math.min(days.length, Math.max(1, Math.floor(width / (40 * Math.max(1, fontScale)))));

  return (
    <View className="flex-row mt-1" onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {Array.from({ length: count }, (_, i) => {
        const start = Math.floor(i * days.length / count);
        const end = Math.floor((i + 1) * days.length / count);
        const columns = end - start;
        const middle = Math.floor((start + end - 1) / 2);
        const date = new Date(`${days[middle].date}T00:00:00Z`);
        const label = period === 'week'
          ? weekDays[date.getUTCDay()]
          : `${date.getUTCMonth() + 1}/${date.getUTCDate()}`;
        // An even group has two middle bars. Align its label with the earlier one.
        const shift = columns % 2 === 0 ? -width / (2 * days.length) : 0;
        return (
          <Text
            key={days[middle].date}
            className="text-xs"
            numberOfLines={1}
            style={{ flex: columns, color, textAlign: 'center', transform: [{ translateX: shift }] }}
          >
            {label}
          </Text>
        );
      })}
    </View>
  );
}

export default function StatsScreen() {
  const tr = useTranslation();
  const isDark = useUIStore((s) => s.isDark);
  const [stats, setStats] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState<Period>('week');

  const version = useRef(0);
  const fetchStats = useCallback(async (silent = false) => {
    const read = ++version.current;
    try {
      const response = await statsApi.getStats(silent);
      if (read !== version.current) return;
      const data = response.data;

      const dailyCompletion = data.charts?.dailyCompletion ?? [];
      const datedCompletion = dailyCompletion.flatMap(({ date, count }) =>
        date ? [{ date, value: count ?? 0 }] : [],
      );
      const legacyCounts = dailyCompletion.map(({ count }) => count ?? 0);

      setStats({
        totalTasks: data.tasks?.total ?? data.totalTasks ?? 0,
        completedTasks: data.tasks?.completed ?? data.completedTasks ?? 0,
        totalFocusMinutes: data.focus?.totalMinutes ?? data.totalFocusMinutes ?? 0,
        completionRate: Math.round(data.tasks?.completionRate ?? data.completionRate ?? 0),
        taskWeek: datedCompletion.length
          ? datedCompletion.slice(-7)
          : legacyTaskDays(data.weeklyData ?? data.monthlyData ?? legacyCounts, 7),
        taskMonth: datedCompletion.length
          ? datedCompletion.slice(-30)
          : legacyTaskDays(data.monthlyData ?? legacyCounts, 30),
        focusDays: data.charts?.dailyFocus?.map(({ date, minutes }) => ({ date, value: minutes })),
        priorityDistribution:
          data.priorityDistribution ??
          (() => {
            const dist = data.charts?.priorityDistribution;
            if (!Array.isArray(dist)) return undefined;
            const result = { high: 0, medium: 0, low: 0, none: 0 };
            dist.forEach((item) => {
              const key = (item.priority || '').toLowerCase();
              if (key === 'high' || key === 'medium' || key === 'low' || key === 'none') {
                result[key] = item.count ?? 0;
              }
            });
            return result;
          })(),
      });
    } catch (error) {
      if (!silent) console.error('获取统计数据失败:', error);
    } finally {
      if (read === version.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void fetchStats();
    const unsubscribe = onWorkspaceRefresh(['tasks', 'groups', 'focus-sessions'], () => fetchStats(true));
    return () => { version.current++; unsubscribe(); };
  }, [fetchStats]));

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchStats();
  }, [fetchStats]);

  const barData = (period === 'week' ? stats?.taskWeek : stats?.taskMonth) ?? [];
  const maxBar = Math.max(...barData.map(({ value }) => value), 1);
  const focusData = stats?.focusDays?.slice(period === 'week' ? -7 : -30) ?? [];
  const axisColor = isDark ? '#9CA3AF' : '#6B7280';

  const pd = stats?.priorityDistribution ?? { high: 0, medium: 0, low: 0, none: 0 };
  const maxPriority = Math.max(pd.high, pd.medium, pd.low, pd.none, 1);
  const focusHours = ((stats?.totalFocusMinutes ?? 0) / 60).toFixed(1);

  if (loading) {
    return (
      <View
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: isDark ? '#111827' : '#F9FAFB' }}
      >
        <ActivityIndicator size="large" color={pageThemes.stats.color} />
      </View>
    );
  }

  const safeStats: StatsData = stats ?? {
    totalTasks: 0,
    completedTasks: 0,
    totalFocusMinutes: 0,
    completionRate: 0,
  };

  return (
    <View className="flex-1" style={{ backgroundColor: isDark ? '#111827' : '#F9FAFB' }}>
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[pageThemes.stats.color]} />
        }
      >
        {/* Summary Cards 2x2 */}
        <View className="flex-row flex-wrap px-4 pt-4">
          {SUMMARY_CARDS.map((card, index) => (
            <View
              key={card.key}
              className={`w-1/2 ${index % 2 === 0 ? 'pr-1.5' : 'pl-1.5'} ${index >= 2 ? 'mt-3' : ''}`}
            >
              <View
                className="rounded-2xl p-4"
                style={{ backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }}
              >
                <View
                  className="w-10 h-10 rounded-full items-center justify-center mb-2"
                  style={{ backgroundColor: card.color + '18' }}
                >
                  <Ionicons name={card.icon} size={20} color={card.color} />
                </View>
                <Text
                  className="text-2xl font-bold"
                  style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
                >
                  {getCardValue(card.key, safeStats)}
                </Text>
                <Text className="text-sm mt-0.5" style={{ color: isDark ? '#6B7280' : '#6B7280' }}>
                  {tr(card.label)}
                </Text>
              </View>
            </View>
          ))}
        </View>

        {/* Period Toggle */}
        <View
          className="mx-4 mt-5 flex-row rounded-full p-1"
          style={{ backgroundColor: isDark ? '#1F2937' : '#E5E7EB' }}
        >
          {(['week', 'month'] as Period[]).map((p) => (
            <Pressable
              key={p}
              className={`flex-1 py-2 items-center rounded-full`}
              style={period === p ? { backgroundColor: pageThemes.stats.color } : undefined}
              onPress={() => setPeriod(p)}
            >
              <Text
                className="text-sm font-medium"
                style={{ color: period === p ? '#FFFFFF' : isDark ? '#9CA3AF' : '#6B7280' }}
              >
                {p === 'week' ? tr("本周") : tr("本月")}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Task Completion Bar Chart */}
        <View
          className="mx-4 mt-4 rounded-2xl p-4"
          style={{ backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }}
        >
          <Text
            className="text-base font-semibold mb-4"
            style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
          >
            {tr("📊 任务完成趋势")}
          </Text>
          {barData.length > 0 ? (
            <View>
              <View className="flex-row items-end" style={{ height: 140 }}>
                {barData.map(({ date, value }) => {
                  const h = Math.max((value / maxBar) * 120, 4);
                  return (
                    <View key={date} className="flex-1 items-center mx-0.5">
                      {value > 0 && (
                        <Text
                          className="text-xs mb-1"
                          style={{ color: isDark ? '#9CA3AF' : '#6B7280' }}
                        >
                          {value}
                        </Text>
                      )}
                      <View className="w-full rounded-t-lg" style={{ backgroundColor: pageThemes.stats.color, height: h }} />
                    </View>
                  );
                })}
              </View>
              <ChartDates days={barData} period={period} color={axisColor} />
            </View>
          ) : (
            <View className="h-36 items-center justify-center">
              <Ionicons name="bar-chart-outline" size={36} color={isDark ? '#4B5563' : '#D1D5DB'} />
              <Text className="mt-2" style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}>
                {tr("暂无数据")}
              </Text>
            </View>
          )}
        </View>

        {/* Focus Time Trend */}
        <View
          className="mx-4 mt-4 rounded-2xl p-4"
          style={{ backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }}
        >
          <Text
            className="text-base font-semibold mb-3"
            style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
          >
            {tr("⏱️ 专注时长趋势")}
          </Text>
          {(() => {
            const maxVal = Math.max(...focusData.map(({ value }) => value), 1);
            const CHART_H = 100;
            const hasData = focusData.some(({ value }) => value > 0);

            if (!hasData) {
              return (
                <View className="h-32 items-center justify-center">
                  <Ionicons
                    name="analytics-outline"
                    size={36}
                    color={isDark ? '#4B5563' : '#D1D5DB'}
                  />
                  <Text className="mt-2" style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}>
                    {tr("暂无专注记录")}
                  </Text>
                </View>
              );
            }

            return (
              <View>
                <View className="flex-row items-end" style={{ height: CHART_H + 20 }}>
                  {focusData.map(({ date, value }) => {
                    const h = (value / maxVal) * CHART_H;
                    return (
                      <View
                        key={date}
                        className="flex-1 items-center justify-end"
                        style={{ height: CHART_H + 20 }}
                      >
                        {value > 0 && (
                          <Text style={{ fontSize: 8, color: '#22C55E', marginBottom: 2 }}>
                            {value}
                          </Text>
                        )}
                        <View
                          className="w-1.5 rounded-full"
                          style={{ height: Math.max(h, 3), backgroundColor: '#22C55E' }}
                        />
                      </View>
                    );
                  })}
                </View>
                <ChartDates days={focusData} period={period} color={axisColor} />
                <View className="items-center mt-2">
                  <Text className="text-3xl font-bold text-green-600">{focusHours}</Text>
                  <Text
                    className="text-sm mt-0.5"
                    style={{ color: isDark ? '#6B7280' : '#6B7280' }}
                  >
                    {tr("总计（小时）")}
                  </Text>
                </View>
              </View>
            );
          })()}
        </View>

        {/* Priority Distribution */}
        <View
          className="mx-4 mt-4 rounded-2xl p-4"
          style={{ backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }}
        >
          <Text
            className="text-base font-semibold mb-3"
            style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
          >
            {tr("🎯 优先级分布")}
          </Text>
          {PRIORITY_CONFIG.map((item) => {
            const count = pd[item.key] ?? 0;
            const widthPct = maxPriority > 0 ? (count / maxPriority) * 100 : 0;
            return (
              <View key={item.key} className="flex-row items-center mb-3">
                <Text className="w-6 text-sm" style={{ color: isDark ? '#9CA3AF' : '#4B5563' }}>
                  {tr(item.label)}
                </Text>
                <View
                  className="flex-1 h-6 rounded-full mx-2 overflow-hidden"
                  style={{ backgroundColor: isDark ? '#374151' : '#F3F4F6' }}
                >
                  <View
                    className="h-full rounded-full"
                    style={{ backgroundColor: item.color, width: `${widthPct}%` }}
                  />
                </View>
                <Text
                  className="w-8 text-sm text-right"
                  style={{ color: isDark ? '#9CA3AF' : '#4B5563' }}
                >
                  {count}
                </Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}
