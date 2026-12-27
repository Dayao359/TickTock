import { useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, Text, View, useWindowDimensions } from 'react-native';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { fields, fieldNames, limits, type Preferences } from '../focusModes';

type Field = typeof fields[number];
type Props = { options: Preferences; close: () => void; save: (options: Preferences) => void; busy?: boolean };
const titles = { work: '专注', short: '短休息', long: '长休息', rounds: '长休间隔' };

function Wheel({ field, value, change, side, row }: {
  field: Field; value: number; change: (n: number) => void; side: number; row: number;
}) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const max = limits[field];
  const list = useRef<FlatList<number>>(null);
  const start = useRef(value - 1);
  // Blank rows allow both endpoints to settle in the highlighted middle row.
  const items = useMemo(() => Array.from({ length: max + side * 2 }, (_, i) => i + 1 - side), [max, side]);
  const pick = (n: number) => {
    const next = Math.min(max, Math.max(1, n));
    change(next);
    list.current?.scrollToOffset({ offset: (next - 1) * row, animated: false });
  };
  return <View style={{ flex: 1 }} accessible accessibilityRole="adjustable" accessibilityLabel={tr(fieldNames[field])}
    accessibilityValue={{ min: 1, max, now: value }}
    accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
    onAccessibilityAction={event => pick(value + (event.nativeEvent.actionName === 'increment' ? 1 : -1))}>
    <FlatList ref={list} data={items} extraData={value} initialScrollIndex={start.current}
      initialNumToRender={9} windowSize={7} showsVerticalScrollIndicator={false}
      getItemLayout={(_, index) => ({ length: row, offset: row * index, index })}
      keyExtractor={String} snapToInterval={row} decelerationRate="fast" bounces={false}
      overScrollMode="never" scrollEventThrottle={16}
      onScroll={event => {
        const n = Math.max(1, Math.min(max, Math.round(event.nativeEvent.contentOffset.y / row) + 1));
        if (n !== value) change(n);
      }}
      renderItem={({ item }) => {
        if (item < 1 || item > max) return <View style={{ height: row }} />;
        const distance = Math.abs(item - value);
        return <Pressable onPress={() => pick(item)} style={{ height: row, justifyContent: 'center' }}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{
            textAlign: 'center', fontVariant: ['tabular-nums'], fontWeight: distance ? '400' : '700',
            fontSize: distance ? 17 : 21, opacity: distance > 1 ? 0.46 : 1,
            color: distance ? (dark ? '#cbd5e1' : '#64748b') : (dark ? '#ffab72' : '#bd4307'),
          }}>{item}</Text>
        </Pressable>;
      }}
    />
  </View>;
}

export function CyclePicker({ options, close, save, busy }: Props) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const { height } = useWindowDimensions();
  const side = height >= 480 ? 2 : 1;
  const row = height >= 400 ? 44 : 34;
  const color = dark ? '#f3f4f6' : '#1f2937';
  const [draft, setDraft] = useState(options);
  return <>
    <Text style={{ paddingHorizontal: 6, paddingBottom: 16, fontSize: 18, fontWeight: '600', color }}>{tr('番茄钟设置')}</Text>
    <View style={{ flexDirection: 'row', marginBottom: 6 }}>
      {fields.map(key => <Text key={key} numberOfLines={1} adjustsFontSizeToFit
        style={{ flex: 1, color, textAlign: 'center', fontWeight: '500' }}>{tr(titles[key])}</Text>)}
    </View>
    <View style={{ height: (side * 2 + 1) * row, flexDirection: 'row' }}>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: side * row, height: row,
        borderRadius: 12, backgroundColor: dark ? '#512e20' : '#fff1e7' }} />
      {fields.map(key => <Wheel key={key + row + side} field={key} row={row} side={side} value={draft[key]}
        change={n => setDraft(prev => prev[key] === n ? prev : { ...prev, [key]: n })} />)}
    </View>
    <View style={{ flexDirection: 'row', marginTop: 4, marginBottom: 16 }}>
      {fields.map(key => <Text key={key} style={{ flex: 1, color: dark ? '#cbd5e1' : '#64748b', fontSize: 12, textAlign: 'center' }}>
        {tr(key === 'rounds' ? '轮' : '分钟')}
      </Text>)}
    </View>
    <ActionRow color="#df5006"
      secondary={{ label: tr('取消'), onPress: close, disabled: busy }}
      primary={{ label: busy ? tr('保存中…') : tr('确定'), onPress: () => save(draft), disabled: busy }} />
  </>;
}

export default function CycleSettings({ open, ...props }: Props & { open: boolean }) {
  return <BottomSheet isOpen={open} onClose={props.close} scrollable={false}>
    <CyclePicker {...props} save={value => { props.save(value); props.close(); }} />
  </BottomSheet>;
}
