import { FlatList, Pressable, Text, View } from 'react-native';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';

export const clockOptions = (count: number) => Array.from({ length: count }, (_, i) => String(i).padStart(2, '0'));
export const minuteOptions = clockOptions(60);

type Column = { label: string; values: string[]; value: string; select: (value: string) => void };

function TimeColumn({ label, values, value, select, rowHeight }: Column & { rowHeight: number }) {
  const dark = useUIStore(s => s.isDark);
  const ink = dark ? '#F3F4F6' : '#1F2937';
  const initialIndex = Math.max(0, values.indexOf(value) - 1);
  const option = (item: string) => <Pressable key={item} accessibilityRole="radio" accessibilityLabel={label + ' ' + item}
    accessibilityState={{ checked: item === value }} onPress={() => select(item)}
    style={{ height: rowHeight, justifyContent: 'center', alignItems: 'center', borderRadius: 8,
      backgroundColor: item === value ? (dark ? '#344D74' : '#E8F0FE') : 'transparent' }}>
    <Text style={{ color: item === value ? (dark ? '#ACCAFF' : '#255CC2') : ink,
      fontWeight: item === value ? '700' : '400', fontVariant: ['tabular-nums'] }}>{item}</Text>
  </Pressable>;
  return <View style={{ flex: 1, minWidth: 0 }}>
    <Text style={{ color: ink, textAlign: 'center', paddingVertical: 4, fontWeight: '600' }}>{label}</Text>
    <FlatList key={values.length} data={values} extraData={value} nestedScrollEnabled
      keyboardShouldPersistTaps="handled" initialNumToRender={values.length <= 60 ? values.length : 8} windowSize={5}
      initialScrollIndex={initialIndex}
      getItemLayout={(_, index) => ({ length: rowHeight, offset: index * rowHeight, index })}
      keyExtractor={item => item} renderItem={({ item }) => option(item)}
    />
  </View>;
}

export default function TimePickerPanel({ first, second, rowHeight, onConfirm, secondary, valid = true }: {
  first: Column; second: Column; rowHeight: number; onConfirm: () => void; valid?: boolean;
  secondary?: { label: string; onPress: () => void };
}) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  return <View style={{ flex: 1, padding: 8 }}>
    <View style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
      <TimeColumn {...first} rowHeight={rowHeight}/>
      <TimeColumn {...second} rowHeight={rowHeight}/>
    </View>
    <View style={{ flexDirection: 'row' }}>
      {secondary && <Pressable accessibilityRole="button" onPress={secondary.onPress}
        style={{ flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center' }}>
        <Text style={{ color: dark ? '#C6CFDC' : '#64748B' }}>{secondary.label}</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" disabled={!valid} accessibilityState={{ disabled: !valid }} onPress={onConfirm}
        style={{ flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center', opacity: valid ? 1 : 0.4 }}>
        <Text style={{ color: dark ? '#9DBDFF' : '#255CC2', fontWeight: '700' }}>{tr('确定')}</Text>
      </Pressable>
    </View>
  </View>;
}
