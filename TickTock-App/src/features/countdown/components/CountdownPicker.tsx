import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useTranslation } from '@/shared/i18n';
import { useColors } from './TimerEditor';
import { currentDay, monthChoices, monthDays, pad, parseDay, type CalendarDay } from '../annualDate';
import { dayLabel, monthLabel } from '../labels';

export type PickerMode = 'date' | 'year' | 'time';
export type Selection = CalendarDay & { time: string };
const range = (n: number, first = 0) => Array.from({ length: n }, (_, i) => i + first);

function Wheel({ values, value, select, label, format, height }: {
  values: number[]; value: number; select: (n: number) => void;
  label: string; format: (n: number) => string; height: number;
}) {
  const colors = useColors();
  const ref = useRef<ScrollView>(null);
  const index = Math.max(0, values.indexOf(value));
  const last = useRef<number | null>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      ref.current?.scrollTo({ y: index * height, animated: last.current !== null });
      last.current = index;
    });
    return () => cancelAnimationFrame(frame);
  }, [index, height, values.length]);
  const snap = (y: number) => {
    const i = Math.max(0, Math.min(values.length - 1, Math.round(y / height)));
    if (i !== index) select(values[i]);
  };
  return <View style={{ flex: 1, height: height * 3 }}>
    <View pointerEvents="none" style={{ position: 'absolute', top: height, width: '100%', height,
      borderColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth }} />
    <ScrollView ref={ref} showsVerticalScrollIndicator={false} snapToInterval={height} decelerationRate="fast"
      bounces={false} contentOffset={{ x: 0, y: index * height }}
      contentContainerStyle={{ paddingVertical: height }}
      onScrollEndDrag={e => {
        if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) snap(e.nativeEvent.contentOffset.y);
      }}
      onMomentumScrollEnd={e => snap(e.nativeEvent.contentOffset.y)}>
      {values.map(v => <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: value === v }}
        accessibilityLabel={label + ' ' + format(v)} onPress={() => select(v)}
        style={{ height, alignItems: 'center', justifyContent: 'center' }}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ['tabular-nums'], color: v === value ? colors.accent : colors.muted,
          fontSize: v === value ? 18 : 15, fontWeight: v === value ? '700' : '400' }}>{format(v)}</Text>
      </Pressable>)}
    </ScrollView>
  </View>;
}

export default function CountdownPicker({ mode, date, time, lunar, birthday, yearless, cancel, confirm }: {
  mode: PickerMode; date: CalendarDay; time: string; lunar: boolean; birthday: boolean;
  yearless: boolean; cancel: () => void; confirm: (v: Selection | null) => void;
}) {
  const tr = useTranslation();
  const c = useColors();
  const { fontScale, height } = useWindowDimensions();
  const row = Math.min(64, Math.max(44, Math.round(46 * fontScale)));
  const thisYear = parseDay(currentDay()).year;
  const [d, setDate] = useState(() => {
    if (mode !== 'year' || !yearless) return date;
    const year = thisYear;
    const month = monthChoices(year, lunar).includes(date.month) ? date.month : Math.abs(date.month);
    return { year, month, day: Math.min(date.day, monthDays(year, month, lunar)) };
  });
  const [hour, minute] = time.split(':').map(Number);
  const [h, setH] = useState(hour);
  const [min, setMin] = useState(minute);
  const months = yearless && lunar && mode === 'date' ?
    range(12, 1).flatMap(n => [n, -n]) : monthChoices(d.year, lunar);
  const validDays = monthDays(yearless ? null : d.year, d.month, lunar);
  const update = (patch: Partial<CalendarDay>) => setDate(prev => {
    // Passing through a non-leap year must not erase the birthday's original leap day or month.
    const result = { ...(mode === 'year' ? date : prev), ...patch };
    if (!(mode === 'date' && yearless) && !monthChoices(result.year, lunar).includes(result.month)) {
      result.month = Math.abs(result.month);
    }
    result.day = Math.min(result.day, monthDays(yearless && mode === 'date' ? null : result.year, result.month, lunar));
    return result;
  });
  const yearWheel = <Wheel label={tr('年份')} height={row} value={d.year} select={year => update({ year })}
    values={range((birthday ? thisYear : Math.max(2100, d.year)) - Math.min(1900, d.year) + 1, Math.min(1900, d.year))}
    format={n => tr('{0}年', n)} />;
  const heading = mode === 'time' ? tr('响铃时间') : mode === 'year' ? tr('出生年份') :
    lunar ? tr('农历日期') : tr('选择日期');
  return <View style={{ paddingHorizontal: 15, paddingVertical: height < 450 ? 10 : 24, gap: 15 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Pressable style={s.button} accessibilityRole="button" onPress={cancel}><Text style={{ color: c.muted }}>{tr('取消')}</Text></Pressable>
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: '600', textAlign: 'center', flexShrink: 1, color: c.text }}>{heading}</Text>
      <Pressable style={s.button} accessibilityRole="button" onPress={() => confirm({ ...d, time: pad(h) + ':' + pad(min) })}>
        <Text style={{ color: c.accent, fontWeight: '700' }}>{tr('确定')}</Text>
      </Pressable>
    </View>
    <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
      {mode === 'time' ? <>
        <Wheel label={tr('小时')} height={row} values={range(24)} value={h} select={setH} format={n => pad(n) + ' ' + tr('时')} />
        <Wheel label={tr('分钟')} height={row} values={range(60)} value={min} select={setMin} format={n => pad(n) + ' ' + tr('分')} />
      </> : mode === 'year' ? <View style={{ width: '50%', flexDirection: 'row', height: row * 3 }}>{yearWheel}</View> : <>
        {!birthday && yearWheel}
        <Wheel label={tr('月份')} height={row} values={months} value={d.month} select={month => update({ month })}
          format={n => monthLabel(n, lunar)} />
        <Wheel label={tr('选择日期')} height={row} values={range(validDays, 1)} value={d.day} select={day => update({ day })}
          format={n => dayLabel(n, lunar)} />
      </>}
    </View>
    {mode === 'year' && <Pressable style={s.button} accessibilityRole="button" onPress={() => confirm(null)}>
      <Text style={{ color: c.accent }}>{tr('不填出生年份')}</Text>
    </Pressable>}
  </View>;
}
const s = StyleSheet.create({
  button: { minHeight: 44, minWidth: 52, justifyContent: 'center', alignItems: 'center' },
});
