import { useState } from 'react';
import { Pressable, View, Text } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from '@/shared/i18n';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import { stamp, rate, type Insight, type Range } from './analysis';
import { Heatmap, HabitChooser } from './Heatmap';
import {
  dayNames,
  Heading,
  Metrics,
  Note,
  Panel,
  pct,
  Segments,
  SheetTitle,
  ui,
  usePalette,
} from './components';

function Distribution({ item: h }: { item: Insight }) {
  const tr = useTranslation(),
    c = usePalette();
  const [mode, setMode] = useState<'week' | 'month'>('week'),
    [slot, setSlot] = useState<number>();
  const weekly = mode === 'week';
  const rows = weekly ? h.byDay : h.byMonth,
    labels = weekly
      ? dayNames()
      : h.byMonth.map((m) => tr('{0}月', Number(stamp(m.day).slice(5, 7))));
  const selected =
    slot ??
    rows.reduce(
      (best, d, i) =>
        (rate(d.hits, d.n) ?? -1) > (rate(rows[best].hits, rows[best].n) ?? -1) ? i : best,
      0,
    );
  const point = rows[selected];
  return (
    <Panel style={{ gap: 14 }}>
      <Segments
        items={[
          ['week', '星期分布'],
          ['month', '月度趋势'],
        ]}
        value={mode}
        select={(k) => {
          setSlot(undefined);
          setMode(k);
        }}
      />
      <View style={{ flexDirection: 'row' }}>
        {rows.map(({ hits, n }, i) => {
          const v = rate(hits, n);
          return (
            <Pressable key={i} onPress={() => setSlot(i)} style={[ui.center, { flex: 1, gap: 5 }]}>
              <Text style={{ fontSize: 11, color: c.ink }}>{pct(v)}</Text>
              <View
                style={{
                  height: 84,
                  width: 17,
                  justifyContent: 'flex-end',
                  backgroundColor: c.quiet,
                  borderRadius: 5,
                }}
              >
                <View
                  style={{
                    height: (v ?? 0) * 0.84,
                    borderRadius: 5,
                    backgroundColor: h.card.color,
                    opacity: i === selected ? 1 : 0.48,
                  }}
                />
              </View>
              <Note color={i === selected ? c.ink : c.dim}>{labels[i]}</Note>
            </Pressable>
          );
        })}
      </View>
      <View style={ui.center}>
        <Note>
          {labels[selected]} ·{' '}
          {point.n
            ? tr(
                h.weekly && weekly
                  ? '打卡 {0}/{1} 天'
                  : h.weekly
                    ? '达标 {0}/{1} 周'
                    : '达标 {0}/{1} 天',
                point.hits,
                point.n,
              )
            : tr('暂无数据')}
        </Note>
      </View>
    </Panel>
  );
}
export function HabitDetail({
  items,
  item: h,
  range,
  change,
  calendar,
  busy,
  undo,
}: {
  items: Insight[];
  item: Insight;
  range: Range;
  change: (id: string) => void;
  calendar: (day: number) => void;
  busy: boolean;
  undo: () => Promise<void>;
}) {
  const c = usePalette(),
    tr = useTranslation(),
    part = h.within(range);
  const [sheet, setSheet] = useState<'records' | 'formula'>(),
    [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<string>(),
    [limit, setLimit] = useState(20);
  const show = (key: 'records' | 'formula') => {
    setSheet(key);
    setConfirm(undefined);
    setLimit(20);
    setOpen(true);
  };
  const close = () => {
    if (!busy) setOpen(false);
  };
  const tone = h.card.color;
  const metric = (n: number) => tr(h.weekly ? '{0} 周' : '{0} 天', n);
  const desc = tr(
    h.weekly ? '近 {0} 个完整周 · {1} 周达标' : '近 {0} 个完整日 · {1} 天达标',
    h.samples,
    h.recent,
  );
  const pending = confirm && confirm === h.card.lastEntryId;
  return (
    <>
      <Metrics
        large
        range={range}
        items={[
          [part.eligible ? part.hits : '—', tr(h.weekly ? '达标周数' : '达标天数')],
          [pct(part.percent), tr('区间达标率'), c.dark ? c.good : tone],
          [part.entries, tr('打卡次数')],
        ]}
      />
      <HabitChooser items={items} current={h} onSelect={change} />
      <Panel style={{ gap: 13 }}>
        <View style={ui.spread}>
          <Pressable style={[ui.row, { flex: 1, gap: 9 }]} onPress={() => show('formula')}>
            <View style={ui.center}>
              <Svg width={55} height={55}>
                <Circle cx={27.5} cy={27.5} r={24} fill="none" stroke={c.quiet} strokeWidth={5} />
                <Circle
                  cx={27.5}
                  cy={27.5}
                  r={24}
                  fill="none"
                  stroke={tone}
                  strokeWidth={5}
                  strokeDasharray={[(Math.PI * 48 * (h.strength ?? 0)) / 100, Math.PI * 48]}
                  rotation={-90}
                  origin="27.5,27.5"
                />
              </Svg>
              <Text style={{ position: 'absolute', fontSize: 13, fontWeight: '700', color: c.ink }}>
                {pct(h.strength)}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={ui.row}>
                <Heading>{tr('习惯强度')}</Heading>
                <Ionicons name="help-circle-outline" size={16} color={c.dim} />
              </View>
              <Note>{h.samples ? desc : tr('暂无完整周期')}</Note>
            </View>
          </Pressable>
          <Pressable onPress={() => show('records')} style={[ui.row, { minHeight: 44, gap: 1 }]}>
            <Note color={c.accent}>{tr('打卡记录')}</Note>
            <Ionicons name="chevron-forward" color={c.accent} size={14} />
          </Pressable>
        </View>
        <Metrics
          items={[
            [metric(h.current), tr('当前连续')],
            [metric(h.longest), tr('历史最长')],
            [metric(h.total), tr('累计达标')],
          ]}
        />
      </Panel>
      <Heatmap item={h} today={h.today} calendar={calendar} />
      <Distribution item={h} />
      <BottomSheet
        isOpen={open}
        onClose={close}
        footer={
          sheet === 'records' && h.card.lastEntryId ? (
            <View style={{ gap: 8, paddingTop: 10 }}>
              {pending && <Note>{tr('确认撤销「{0}」最近一次打卡？', h.card.name)}</Note>}
              <View style={ui.row}>
                {pending && (
                  <Pressable
                    disabled={busy}
                    style={[ui.button, { flex: 1, backgroundColor: c.quiet }]}
                    onPress={() => setConfirm(undefined)}
                  >
                    <Text style={{ color: c.ink }}>{tr('取消')}</Text>
                  </Pressable>
                )}
                <Pressable
                  disabled={busy}
                  style={[ui.button, { flex: 2, backgroundColor: c.quiet }]}
                  onPress={async () => {
                    if (!pending) return setConfirm(h.card.lastEntryId ?? undefined);
                    await undo();
                    setConfirm(undefined);
                  }}
                >
                  <Ionicons
                    name="arrow-undo-outline"
                    color={c.dark ? '#fda9a0' : '#be4239'}
                    size={16}
                  />
                  <Text style={{ color: c.dark ? '#fda9a0' : '#be4239' }}>
                    {tr(pending ? '确认撤销' : '撤销最近一次打卡')}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : undefined
        }
      >
        <SheetTitle
          title={sheet === 'records' ? h.card.name + ' · ' + tr('打卡记录') : tr('习惯强度')}
          close={close}
        />
        {sheet === 'formula' ? (
          <View style={{ gap: 14, paddingBottom: 18 }}>
            <Heading>
              {h.samples
                ? h.recent + ' / ' + h.samples + ' = ' + pct(h.strength)
                : tr('暂无完整周期')}
            </Heading>
            <Note>
              {tr(
                h.weekly
                  ? '最近 8 个完整周内，达标周数占统计周数的比例。每周一开始，同一天只计一次。'
                  : '最近 28 个完整日内，达标天数占统计天数的比例。当天未结束时不计入强度。',
              )}
            </Note>
            <Note>
              {tr(
                h.weekly ? '每周打卡至少 {0} 天算达标。' : '每天打卡至少 {0} 次算达标。',
                h.weekly ? h.card.targetCount : h.minimum,
              )}
            </Note>
            <Note>{tr('从首次打卡开始统计，已完成卡片截止到完成日。')}</Note>
          </View>
        ) : (
          <>
            {!h.card.history.length && <Note>{tr('暂无数据')}</Note>}
            {h.card.history.slice(0, limit).map((row) => (
              <View
                key={row.day}
                style={[ui.spread, { minHeight: 45, borderBottomWidth: 0.5, borderColor: c.line }]}
              >
                <Text style={{ color: c.ink }}>{row.day}</Text>
                <Note>
                  {tr('{0} 次', row.count)} ·{' '}
                  {tr(h.weekly ? '已打卡' : row.count >= h.minimum ? '已达标' : '部分完成')}
                </Note>
              </View>
            ))}
            {limit < h.card.history.length && (
              <Pressable style={ui.button} onPress={() => setLimit(limit + 20)}>
                <Note color={c.accent}>{tr('查看更多')}</Note>
              </Pressable>
            )}
          </>
        )}
      </BottomSheet>
    </>
  );
}
