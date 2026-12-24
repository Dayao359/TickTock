import { useRef, useState } from 'react';
import { FlatList, Platform, Pressable, Text, View } from 'react-native';
import { DropdownRow, type DropdownControls } from '@/features/settings/components/SettingsDropdown';
import { AnchoredMenu } from '@/shared/components/ui/AnchoredMenu';
import { useTranslation } from '@/shared/i18n';
import { completionLimits, type RepeatUnit } from '@/shared/lib/taskSchedule';
import { useUIStore } from '@/state/ui/useUIStore';

const units = Object.keys(completionLimits) as RepeatUnit[];
const names = { day: '天', week: '周', month: '个月', year: '年' };
const numbers = Array.from({ length: completionLimits.day }, (_, i) => String(i + 1));
export function intervalText(count: number, unit: RepeatUnit, tr: ReturnType<typeof useTranslation>) {
  return count + ' ' + tr(names[unit]);
}

function Wheel({ label, items, index, select, height }: {
  label: string;
  items: string[];
  index: number;
  select: (index: number) => void;
  height: number;
}) {
  const list = useRef<FlatList<string>>(null);
  const dark = useUIStore((s) => s.isDark);
  const accent = dark ? '#ACCAFF' : '#255CC2';
  const muted = dark ? '#AFBDCF' : '#5F6D81';
  return (
    <FlatList
      ref={list}
      style={{ flex: 1 }}
      data={['', '', ...items, '', '']}
      keyExtractor={(_, i) => String(i)}
      getItemLayout={(_, i) => ({ length: height, offset: i * height, index: i })}
      initialScrollIndex={index}
      initialNumToRender={9}
      windowSize={5}
      snapToInterval={height}
      decelerationRate="fast"
      showsVerticalScrollIndicator={false}
      bounces={false}
      scrollEventThrottle={16}
      onScroll={({ nativeEvent }) => {
        const next = Math.max(0, Math.min(items.length - 1, Math.round(nativeEvent.contentOffset.y / height)));
        if (next !== index) select(next);
      }}
      renderItem={({ item, index: position }) => {
        if (!item) return <View style={{ height }} />;
        const i = position - 2;
        const checked = i === index;
        return (
          <Pressable
            accessibilityRole="radio"
            accessibilityLabel={label + ' ' + item}
            accessibilityState={{ checked }}
            onPress={() => {
              list.current?.scrollToOffset({ offset: i * height, animated: false });
              select(i);
            }}
            style={{ height, justifyContent: 'center', alignItems: 'center' }}
          >
            <Text style={{
              fontSize: checked ? 18 : 16, fontWeight: checked ? '700' : '400',
              fontVariant: ['tabular-nums'], color: checked ? accent : muted,
              opacity: Math.abs(i - index) > 1 ? 0.6 : 1,
            }}>{item}</Text>
          </Pressable>
        );
      }}
    />
  );
}

type Props = DropdownControls & {
  count: number;
  unit: RepeatUnit;
  confirm: (count: number, unit: RepeatUnit) => void;
};

export default function CompletionIntervalDropdown({ count, unit, confirm, ...controls }: Props) {
  const tr = useTranslation();
  const dark = useUIStore((s) => s.isDark);
  const [amount, setAmount] = useState(count);
  const [period, setPeriod] = useState(unit);
  const limit = completionLimits[period];
  const selected = Math.min(amount, limit);
  return (
    <DropdownRow
      {...controls}
      edgeAligned
      title={tr('完成后间隔')}
      value={intervalText(count, unit, tr)}
      onOpen={() => {
        setAmount(count);
        setPeriod(unit);
        controls.onOpen();
      }}
    >
      {(anchor) => (
        <AnchoredMenu anchor={anchor} preferredWidth={224} count={5.5} fitOptions scroll={false}
          inline={Platform.OS === 'ios'} onClose={controls.onClose}>
          {(rowHeight) => {
            const height = rowHeight - 8;
            return (
              <View style={{ flex: 1, paddingHorizontal: 10, justifyContent: 'center' }}>
                <View style={{ height: height * 5, flexDirection: 'row' }}>
                  <View pointerEvents="none" style={{
                    position: 'absolute', top: height * 2, left: 0, right: 0, height, borderRadius: 10,
                    backgroundColor: dark ? '#344D74' : '#E8F0FE',
                  }} />
                  <Wheel key={period} label={tr('间隔数值')} items={numbers.slice(0, limit)}
                    height={height} index={selected - 1} select={(i) => setAmount(i + 1)} />
                  <Wheel label={tr('间隔单位')} items={units.map((u) => tr(names[u]))}
                    height={height} index={units.indexOf(period)} select={(i) => setPeriod(units[i])} />
                </View>
                <View style={{ flexDirection: 'row', marginTop: 6 }}>
                  <Pressable accessibilityRole="button" onPress={controls.onClose}
                    style={{ flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
                    <Text style={{ color: dark ? '#AFBDCF' : '#5F6D81', fontSize: 15 }}>{tr('取消')}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={() => {
                    confirm(selected, period);
                    controls.onClose();
                  }} style={{ flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
                    <Text style={{ color: dark ? '#ACCAFF' : '#255CC2', fontSize: 15, fontWeight: '700' }}>
                      {tr('确定')}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        </AnchoredMenu>
      )}
    </DropdownRow>
  );
}
