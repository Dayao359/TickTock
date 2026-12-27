import { memo, useRef } from 'react';
import { View, Pressable, Text, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { TabSwipeBoundary } from '@/shared/components/navigation/SwipeableTabPager';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTranslation } from '@/shared/i18n';
import { monday, month, stamp, type Insight, type Range, type Period } from './analysis';
import { Heading, Note, Panel, pct, ui, usePalette } from './components';

export const Heatmap = memo(function Heatmap({
  item,
  today,
  choose,
  calendar,
}: {
  item?: Insight;
  today: number;
  choose?: () => void;
  calendar: (d: number) => void;
}) {
  const c = usePalette(),
    tr = useTranslation(),
    touchWidth = useRef(0);
  const now = item?.today ?? today;
  const start = monday(now) - 52 * 7;
  // Render in 53 x 7 logical cells immediately, even before the first onLayout event.
  const unit = 6,
    tone = item?.card.color ?? c.accent,
    ink = c.dark ? c.accent : tone;
  const labels = Array.from({ length: 12 }, (_, i) => month(now, i - 11)).filter(
    (d, i) => i % 2 === 0 && d >= start,
  );
  const tip = !item
    ? ''
    : item.weekly
      ? tr('本周 {0}/{1} 天', item.weekCount, item.card.targetCount)
      : tr('今日 {0}/{1} 次', item.card.todayCount, item.minimum);
  // Batch cells with the same fill so switching periods doesn't mount 371 SVG views.
  const paths = ['', '', '', ''];
  const side = Math.max(0, unit - 1.2);
  for (let d = start; d <= now; d++) {
    const i = d - start;
    const level =
      !item || d < item.start || d > item.end
        ? 0
        : item.checked(d)
          ? 3
          : item.counts.has(d)
            ? 2
            : 1;
    paths[level] +=
      'M' +
      (Math.floor(i / 7) * unit + 0.6).toFixed(2) +
      ' ' +
      ((i % 7) * unit + 0.6).toFixed(2) +
      'h' +
      side.toFixed(2) +
      'v' +
      side.toFixed(2) +
      'h-' +
      side.toFixed(2) +
      'Z';
  }
  return (
    <Panel style={{ paddingTop: 4, paddingBottom: 10 }}>
      <View style={ui.spread}>
        <Heading>{tr('近 53 周热力图')}</Heading>
        {item && choose && (
          <Pressable style={[ui.row, { flex: 1, height: 41, gap: 2 }]} onPress={choose}>
            <Text
              style={{ flexShrink: 1, fontSize: 13, fontWeight: '600', color: ink }}
              numberOfLines={1}
            >
              {item.card.name}
            </Text>
            <Ionicons name="chevron-down" size={13} color={ink} />
          </Pressable>
        )}
        {item ? (
          <Pressable style={[ui.row, { gap: 3, height: 41 }]} onPress={() => calendar(now)}>
            <Ionicons name="calendar-outline" size={14} color={ink} />
            <Text style={{ color: ink, fontSize: 13 }}>{tr('月历')}</Text>
            <Ionicons name="chevron-forward" size={12} color={ink} />
          </Pressable>
        ) : (
          <View style={{ height: 41 }} />
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={!item}
        accessibilityLabel={tr('月历')}
        onLayout={(e) => {
          touchWidth.current = e.nativeEvent.layout.width;
        }}
        onPress={(e) => {
          const cell = touchWidth.current / 53;
          if (!cell) return;
          const { locationX: x, locationY: y } = e.nativeEvent;
          const col = Math.min(52, Math.max(0, Math.floor(x / cell)));
          const row = Math.max(0, Math.min(6, Math.floor((y - 18) / cell)));
          calendar(Math.min(now, start + col * 7 + row));
        }}
      >
        <View pointerEvents="none" style={{ height: 18 }}>
          {labels.map((d) => (
            <Text
              key={d}
              style={{
                position: 'absolute',
                left: `${(Math.floor((d - start) / 7) * 100) / 53}%`,
                fontSize: 10,
                color: c.dim,
              }}
            >
              {tr('{0}月', Number(stamp(d).slice(5, 7)))}
            </Text>
          ))}
        </View>
        <View pointerEvents="none" style={{ width: '100%', aspectRatio: 53 / 7 }}>
          <Svg width="100%" height="100%" viewBox="0 0 318 42" preserveAspectRatio="none">
            {paths.map((path, i) =>
              path ? (
                <Path
                  key={i}
                  d={path}
                  fill={[c.quiet, c.quiet, tone, tone][i]}
                  opacity={[0.65, 1, 0.4, 1][i]}
                />
              ) : null,
            )}
            <Rect
              x={52 * unit + 0.6}
              y={((now - start) % 7) * unit + 0.6}
              width={side}
              height={side}
              rx={1}
              fill="none"
              stroke={c.ink}
              strokeWidth={0.85}
            />
          </Svg>
        </View>
      </Pressable>
      {!item ? (
        <View style={{ marginTop: 8 }}>
          <Note>{tr('在沙漏页创建打卡卡片后，就能在这里查看打卡记录。')}</Note>
        </View>
      ) : (
        <View style={[ui.spread, { marginTop: 8, flexWrap: 'wrap' }]}>
          <View style={ui.row}>
            {[
              [c.quiet, tr('未打卡')],
              ...(item.minimum > 1 ? [[tone + '65', tr('部分完成')]] : []),
              [tone, tr(item.weekly ? '已打卡' : '已达标')],
            ].map(([bg, name]) => (
              <View key={name} style={[ui.row, { gap: 3 }]}>
                <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: bg }} />
                <Text style={{ fontSize: 10, color: c.dim }}>{name}</Text>
              </View>
            ))}
          </View>
          <Note color={ink}>{item.card.completedAt ? tr('已完成') : tip}</Note>
        </View>
      )}
    </Panel>
  );
});

export function HabitChooser({
  items,
  current,
  onSelect,
}: {
  items: Insight[];
  current?: Insight;
  onSelect: (id: string) => void;
}) {
  const c = usePalette();
  return (
    <TabSwipeBoundary scrollable>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 7 }}
      >
        {items.map(({ card }) => (
          <Pressable
            key={card.id}
            style={[
              ui.row,
              {
                paddingHorizontal: 12,
                height: 40,
                borderRadius: 13,
                backgroundColor: card === current?.card ? card.color + '25' : c.quiet,
              },
            ]}
            onPress={() => onSelect(card.id)}
          >
            <Ionicons name={card.icon} size={17} color={card.color} />
            <Text
              numberOfLines={1}
              style={{
                maxWidth: 175,
                color: card === current?.card && !c.dark ? card.color : c.ink,
                fontWeight: card === current?.card ? '700' : '400',
              }}
            >
              {card.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </TabSwipeBoundary>
  );
}

export function HabitTable({
  items,
  open,
  range,
  period,
}: {
  items: Insight[];
  open: (id: string) => void;
  range: Range;
  period: Period;
}) {
  const tr = useTranslation(),
    c = usePalette();
  const cell = (text: string, flex = 1, color = c.dim) => (
    <Text
      adjustsFontSizeToFit
      numberOfLines={1}
      style={{ flex, fontSize: 12, textAlign: 'center', color }}
    >
      {text}
    </Text>
  );
  const label = { custom: '区间达标', week: '周打卡', month: '月打卡', today: '今日' }[period];
  return (
    <Panel>
      <View style={[ui.row, { paddingBottom: 6 }]}>
        <View style={{ flex: 1.6 }}>
          <Heading>{tr('习惯分析')}</Heading>
        </View>
        {cell(tr('连续'))}
        {cell(tr(label), 1.65)}
        {cell(tr('强度'))}
        <View style={{ width: 14 }} />
      </View>
      {!items.length && <Note>{tr('还没有打卡卡片')}</Note>}
      {items.map((item) => {
        const { card } = item,
          part = item.within(range),
          size = period === 'week' ? 7 : 16;
        return (
          <Pressable
            key={card.id}
            onPress={() => open(card.id)}
            style={[ui.row, { minHeight: 49, borderTopWidth: 0.5, borderColor: c.line }]}
          >
            <View style={[ui.row, { flex: 1.6 }]}>
              <Ionicons name={card.icon} size={16} color={card.color} />
              <Text
                numberOfLines={1}
                style={{ flexShrink: 1, color: c.ink, fontWeight: '500', fontSize: 13 }}
              >
                {card.name}
              </Text>
            </View>
            {cell(tr(item.weekly ? '{0} 周' : '{0} 天', item.current), 1, c.ink)}
            {period === 'custom' || period === 'today' ? (
              cell(
                !part.eligible
                  ? '—'
                  : period === 'custom'
                    ? part.hits + ' / ' + part.eligible
                    : item.weekly
                      ? tr('{0} 次', card.todayCount)
                      : card.todayCount + '/' + item.minimum,
                1.65,
                c.ink,
              )
            ) : (
              <View style={{ flex: 1.65, flexDirection: 'row', flexWrap: 'wrap' }}>
                {Array.from({ length: range.to - range.from + 1 }, (_, i) => {
                  const day = range.from + i;
                  return (
                    <View
                      key={i}
                      style={{
                        width: (100 / size + '%') as `${number}%`,
                        aspectRatio: 1,
                        padding: size === 7 ? 1 : 0.5,
                      }}
                    >
                      <View
                        style={{
                          flex: 1,
                          borderRadius: size === 7 ? 2 : 1,
                          backgroundColor:
                            day < item.start || day > item.end
                              ? c.quiet + '77'
                              : item.checked(day)
                                ? card.color
                                : item.counts.has(day)
                                  ? card.color + '60'
                                  : c.quiet,
                        }}
                      />
                    </View>
                  );
                })}
              </View>
            )}
            {cell(pct(item.strength), 1, c.dark ? c.ink : card.color)}
            <Ionicons name="chevron-forward" size={14} color={c.dim} />
          </Pressable>
        );
      })}
    </Panel>
  );
}
