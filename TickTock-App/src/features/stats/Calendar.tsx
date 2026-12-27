import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import { useTranslation } from '@/shared/i18n';
import { month, stamp, weekday, type Range, type Insight } from './analysis';
import { dayNames, Heading, Note, SheetTitle, ui, usePalette } from './components';

export function Calendar({
  today,
  initial,
  habit,
  onApply,
  close,
  open,
}: {
  today: number;
  initial: Range;
  habit?: Insight;
  onApply: (range: Range) => void;
  close: () => void;
  open: boolean;
}) {
  const tr = useTranslation(),
    c = usePalette();
  const [start, setStart] = useState(initial.from),
    [end, setEnd] = useState<number | null>(initial.to);
  const [last, setLast] = useState(false),
    [first, setFirst] = useState(month(initial.to));
  const [months, setMonths] = useState(false);
  const next = month(first, 1),
    year = Number(stamp(first).slice(0, 4)),
    num = Number(stamp(first).slice(5, 7));
  const accent = habit?.card.color ?? c.accent;
  const pick = (day: number) => {
    if (habit) {
      setStart(day);
      setEnd(day);
      return;
    }
    if (!last || day < start) {
      setStart(day);
      setEnd(null);
      setLast(true);
    } else {
      setEnd(day);
      setLast(false);
    }
  };
  const move = (dir: number) => setFirst(month(first, dir * (months ? 12 : 1)));
  const nav = (prev: boolean) => {
    const disabled = !prev && (months ? year >= Number(stamp(today).slice(0, 4)) : next > today);
    return (
      <Pressable
        accessibilityLabel={prev ? tr('上一页') : tr('下一页')}
        disabled={disabled}
        onPress={() => move(prev ? -1 : 1)}
        style={[ui.center, { width: 44, height: 44, opacity: disabled ? 0.25 : 1 }]}
      >
        <Ionicons name={prev ? 'chevron-back' : 'chevron-forward'} color={c.ink} size={19} />
      </Pressable>
    );
  };
  const amount = habit?.counts.get(start) ?? 0;
  return (
    <BottomSheet
      isOpen={open}
      onClose={close}
      footer={
        !habit ? (
          <View style={[ui.row, { paddingTop: 12, gap: 10 }]}>
            <Pressable style={[ui.button, { flex: 1, backgroundColor: c.quiet }]} onPress={close}>
              <Text style={{ color: c.ink }}>{tr('取消')}</Text>
            </Pressable>
            <Pressable
              disabled={end == null}
              style={[
                ui.button,
                { flex: 2, backgroundColor: '#087f98', opacity: end == null ? 0.42 : 1 },
              ]}
              onPress={() => end != null && onApply({ from: start, to: end })}
            >
              <Text style={{ color: 'white', fontWeight: '700' }}>
                {tr('确定')}
                {end != null ? ' · ' + tr('{0} 天', end - start + 1) : ''}
              </Text>
            </Pressable>
          </View>
        ) : undefined
      }
    >
      <SheetTitle
        title={habit ? habit.card.name + ' · ' + tr('月历') : tr('自定义时间范围')}
        close={close}
      />
      {!habit && (
        <View style={[ui.row, { gap: 10 }]}>
          {[start, end].map((d, i) => (
            <Pressable
              key={i}
              onPress={() => {
                setLast(i === 1);
                setFirst(month(d ?? start));
                setMonths(false);
              }}
              style={{
                flex: 1,
                paddingHorizontal: 12,
                paddingVertical: 9,
                borderRadius: 12,
                gap: 4,
                backgroundColor: c.quiet,
                borderWidth: 1,
                borderColor: last === (i === 1) ? accent : 'transparent',
              }}
            >
              <Note>{i ? tr('结束日期') : tr('开始日期')}</Note>
              <Heading>{d == null ? tr('请选择') : stamp(d).replaceAll('-', '.')}</Heading>
            </Pressable>
          ))}
        </View>
      )}
      <View style={ui.spread}>
        {nav(true)}
        <Pressable onPress={() => setMonths(!months)} style={[ui.row, { height: 44 }]}>
          <Heading>{months ? year : tr('{0} 年 {1} 月', year, num)}</Heading>
          <Ionicons name={months ? 'chevron-up' : 'chevron-down'} size={14} color={c.dim} />
        </Pressable>
        {nav(false)}
      </View>
      {months ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {Array.from({ length: 12 }, (_, i) => {
            const day = month(first, i + 1 - num);
            return (
              <Pressable
                key={i}
                disabled={day > today}
                style={[ui.center, { width: '25%', height: 58, opacity: day > today ? 0.3 : 1 }]}
                onPress={() => {
                  setFirst(day);
                  setMonths(false);
                }}
              >
                <Text style={{ color: day === first ? accent : c.ink }}>{tr('{0}月', i + 1)}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {dayNames().map((name, i) => (
            <View key={i} style={[ui.center, { width: '14.2857%', height: 25 }]}>
              <Note>{name}</Note>
            </View>
          ))}
          {Array.from({ length: next - first + weekday(first) }, (_, i) => {
            const day = first + i - weekday(first);
            if (day < first) return <View key={i} style={{ width: '14.2857%' }} />;
            const edge = day === start || day === end,
              inRange = end != null && day > start && day < end;
            const checked = habit?.checked(day);
            const fill = edge
              ? accent
              : inRange
                ? accent + '20'
                : checked
                  ? accent + '40'
                  : habit?.counts.has(day)
                    ? accent + '20'
                    : 'transparent';
            return (
              <Pressable
                key={day}
                accessibilityLabel={stamp(day)}
                accessibilityState={{ selected: edge }}
                disabled={day > today}
                onPress={() => pick(day)}
                style={[
                  ui.center,
                  { width: '14.2857%', height: 39, opacity: day > today ? 0.3 : 1 },
                ]}
              >
                <View
                  style={[
                    ui.center,
                    {
                      width: '100%',
                      height: 35,
                      backgroundColor: fill,
                      borderRadius: edge || habit ? 11 : 0,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: edge || day === today ? '700' : '400',
                      color: edge ? (c.dark && !habit ? c.page : '#fff') : c.ink,
                    }}
                  >
                    {day - first + 1}
                  </Text>
                  {habit?.counts.has(day) && (
                    <View
                      style={{
                        position: 'absolute',
                        bottom: 3,
                        width: 5,
                        height: 5,
                        borderRadius: 3,
                        backgroundColor: edge ? 'white' : accent,
                        opacity: checked ? 1 : 0.48,
                      }}
                    />
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      {habit && (
        <View style={[ui.spread, { paddingVertical: 15 }]}>
          <Heading>{stamp(start)}</Heading>
          <Note>
            {!amount
              ? tr('未打卡')
              : tr('{0} 次', amount) +
                ' · ' +
                (habit.weekly
                  ? tr('已打卡')
                  : habit.checked(start)
                    ? tr('已达标')
                    : tr('部分完成'))}
          </Note>
        </View>
      )}
    </BottomSheet>
  );
}
