import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { dayInfo } from '@/shared/lib/workCalendar';
import type { completionPreview, RestPolicy } from '@/shared/lib/taskSchedule';

const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
type Props = {
  base: string;
  completed: boolean;
  interval: string;
  policy: RestPolicy;
  preview: ReturnType<typeof completionPreview>;
};

export default function CompletionPreview({ base, completed, interval, policy, preview }: Props) {
  const tr = useTranslation();
  const dark = useUIStore((s) => s.isDark);
  const [folded, setFolded] = useState(false);
  const ink = dark ? '#F1F5F9' : '#182331', muted = dark ? '#AFBDCF' : '#5F6D81';
  const accent = dark ? '#9DBDFF' : '#255CC2', orange = dark ? '#FFBB77' : '#A64D0A';
  const green = dark ? '#78D9B1' : '#157759';
  const { nominal, actual, skipped } = preview;
  const info = dayInfo(nominal);
  const md = (date: string) => tr('{0}月{1}日', Number(date.slice(5, 7)), Number(date.slice(8)));
  const estimated = policy !== 'none' && actual && (info.estimated || dayInfo(actual).estimated);
  function hint() {
    if (!actual) return tr('暂无可用工作日，请更换间隔或休息日规则');
    if (skipped) return tr('{0} 起跳过 {1} 期', md(nominal), skipped);
    if (nominal === actual) return tr('勾选完成后生成下一次任务');
    if (policy === 'previous' && actual > nominal) return tr('提前后不晚于完成日，已改为顺延');
    const reason = info.holiday ? tr('{0}逢{1}', md(nominal), tr(info.holiday)) : tr('{0}为周末', md(nominal));
    return tr(actual < nominal ? '{0}，已提前至工作日' : '{0}，已顺延至工作日', reason);
  }
  function endpoint(label: string, date: string | null, color: string) {
    const day = date && dayInfo(date);
    return (
      <View style={{ flex: 1, alignItems: 'center', gap: 3 }}>
        <Text style={{ fontSize: 12, color: muted }}>{label}</Text>
        <Text style={{ fontSize: 19, fontWeight: '700', color }}>{date ? md(date) : '—'}</Text>
        {date && day && (
          <Text style={{ fontSize: 12, textAlign: 'center', color: muted }}>
            {date.slice(0, 4) !== base.slice(0, 4) && tr('{0}年', date.slice(0, 4)) + ' '}
            {tr(weekdays[new Date(date + 'T00:00:00Z').getUTCDay()])}
            {(day.makeup || day.holiday) && (
              <Text style={{ color: day.makeup ? orange : green }}> {tr(day.makeup ? '补班' : '放假')}</Text>
            )}
          </Text>
        )}
      </View>
    );
  }
  return (
    <View style={{ paddingBottom: 6, gap: 5 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !folded }}
        onPress={() => setFolded(!folded)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42 }}
      >
        <Ionicons name="calendar-outline" size={16} color={muted} />
        <Text style={{ flex: 1, fontSize: 13, color: muted }}>{tr('日期预览')}</Text>
        <Ionicons name={folded ? 'chevron-down' : 'chevron-up'} size={16} color={muted} />
      </Pressable>
      {!folded && (
        <Animated.View entering={FadeIn.duration(160)} accessibilityLiveRegion="polite"
          style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 6 }}>
          {endpoint(tr(completed ? '实际完成' : '假设完成'), base, ink)}
          <View style={{ flex: 0.75, alignItems: 'center', gap: 3 }}>
            <Text style={{ fontSize: 13, color: muted }}>+ {interval}</Text>
            <View style={{ width: '90%', flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ height: 1, flex: 1, backgroundColor: muted }} />
              <Ionicons name="chevron-forward" size={14} color={muted} style={{ marginLeft: -10 }} />
            </View>
          </View>
          {endpoint(tr('下次截止'), actual, accent)}
        </Animated.View>
      )}
      {(!folded || !actual) && <Text style={{ fontSize: 12, color: actual ? muted : orange }}>{hint()}</Text>}
      {!folded && !!estimated && (
        <Text style={{ fontSize: 12, color: muted }}>{tr('未收录年份按周一至周五预估')}</Text>
      )}
    </View>
  );
}
