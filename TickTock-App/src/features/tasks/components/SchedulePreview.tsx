import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { dayInfo } from '@/shared/lib/workCalendar';
import type { RepeatRule } from '@/shared/types';

type Entry = { nominal: string; actual: string | null };

export default function SchedulePreview({ rows, rule }: { rows: Entry[]; rule: RepeatRule }) {
  const tr = useTranslation();
  const dark = useUIStore((s) => s.isDark);
  const [folded, setFolded] = useState(false);
  const ink = dark ? '#F1F5F9' : '#182331',
    muted = dark ? '#AFBDCF' : '#5F6D81';
  const accent = dark ? '#9DBDFF' : '#255CC2',
    orange = dark ? '#FFBB77' : '#A64D0A';
  const green = dark ? '#78D9B1' : '#157759',
    line = dark ? '#465367' : '#D9E1EB';
  const md = (d: string) => tr('{0}月{1}日', Number(d.slice(5, 7)), Number(d.slice(8)));
  const week = (d: string) =>
    tr(['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(d + 'T00:00:00Z').getUTCDay()]);
  if (!rows.length) return null;
  const year = rows[0].nominal.slice(0, 4),
    lastYear = rows[rows.length - 1].nominal.slice(0, 4);
  const estimated = rows.some((r) => dayInfo(r.nominal).estimated || (r.actual && dayInfo(r.actual).estimated));
  if (rule === 'weekday') {
    return (
      <View style={{ gap: 7, marginVertical: 6 }}>
        <Text style={{ color: muted, fontSize: 13 }}>{tr('后续三次')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {rows.map(({ nominal }, i) => {
            const info = dayInfo(nominal);
            return (
              <View
                key={nominal}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
              >
                <View style={{ flexShrink: 1 }}>
                  <Text style={{ color: ink, fontWeight: '600', fontSize: 16 }}>{md(nominal)}</Text>
                  <Text style={{ color: muted, fontSize: 12 }}>
                    {week(nominal)}
                    <Text style={{ color: info.makeup ? orange : green }}>
                      {info.makeup ? ' ' + tr('补班') : info.holiday ? ' ' + tr('放假') : ''}
                    </Text>
                  </Text>
                </View>
                {i < rows.length - 1 && (
                  <Ionicons name="arrow-forward" size={16} color={muted} style={{ marginRight: 6 }} />
                )}
              </View>
            );
          })}
        </View>
        {estimated && <Text style={{ fontSize: 12, color: muted }}>{tr('未收录年份按周一至周五预估')}</Text>}
      </View>
    );
  }
  const yearly = rule === 'yearly';
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !folded }}
        onPress={() => setFolded(!folded)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42 }}
      >
        <Ionicons name="calendar-outline" size={16} color={muted} />
        <Text style={{ flex: 1, color: muted, fontSize: 13 }}>{tr('日期预览')}</Text>
        <Text style={{ color: muted, fontSize: 12 }}>
          {tr('{0}年', year === lastYear ? year : year + ' – ' + lastYear)}
        </Text>
        <Ionicons name={folded ? 'chevron-down' : 'chevron-up'} size={16} color={muted} />
      </Pressable>
      {!folded && (
        <Animated.View entering={FadeIn.duration(160)} accessibilityLiveRegion="polite">
          {rows.map(({ nominal, actual }, i) => {
            const info = dayInfo(nominal);
            const merged = actual && rows.slice(0, i).some((r) => r.actual === actual);
            const moved = actual && actual !== nominal && !merged;
            const reason = info.makeup
              ? tr('补班')
              : info.holiday
                ? tr(info.holiday)
                : !info.working
                  ? tr('周末')
                  : '';
            return (
              <View key={nominal} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 37, gap: 5 }}>
                <View style={{ width: 12, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}>
                  {i > 0 && (
                    <View
                      style={{ position: 'absolute', top: 0, bottom: '60%', width: 1, backgroundColor: line }}
                    />
                  )}
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: !actual ? orange : moved ? accent : line,
                    }}
                  />
                  {i + 1 < rows.length && (
                    <View
                      style={{ position: 'absolute', bottom: 0, top: '60%', width: 1, backgroundColor: line }}
                    />
                  )}
                </View>
                <View
                  style={{ flex: 1.2, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5 }}
                >
                  <Text style={{ color: ink }}>{yearly ? nominal.replace(/-/g, '/') : md(nominal)}</Text>
                  {!yearly && <Text style={{ fontSize: 12, color: ink }}>{week(nominal)}</Text>}
                  {!!reason && <Text style={{ fontSize: 12, color: info.makeup ? orange : green }}>{reason}</Text>}
                </View>
                {moved && <Ionicons name="arrow-forward" size={16} color={muted} />}
                <View style={{ flex: 1, alignItems: 'flex-end' }}>
                  {moved && actual ? (
                    <Text style={{ color: accent, fontWeight: '600', textAlign: 'right' }}>
                      {actual.slice(0, 4) !== nominal.slice(0, 4) ? actual.replace(/-/g, '/') : md(actual)}
                      <Text style={{ fontWeight: '400', fontSize: 12 }}> {week(actual)}</Text>
                      {dayInfo(actual).makeup && <Text style={{ fontSize: 12, color: orange }}> {tr('班')}</Text>}
                    </Text>
                  ) : (
                    <Text style={{ color: actual ? muted : orange, fontSize: 13 }}>
                      {!actual ? tr('本次跳过') : merged ? tr('同日合并') : tr('照常')}
                    </Text>
                  )}
                </View>
              </View>
            );
          })}
          {estimated && <Text style={{ fontSize: 12, color: muted }}>{tr('未收录年份按周一至周五预估')}</Text>}
        </Animated.View>
      )}
    </View>
  );
}
