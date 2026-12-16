import { useState } from 'react';
import { Platform } from 'react-native';
import { DropdownRow, type DropdownControls } from '@/features/settings/components/SettingsDropdown';
import { AnchoredMenu } from '@/shared/components/ui/AnchoredMenu';
import { useTranslation } from '@/shared/i18n';
import TimePickerPanel, { clockOptions, minuteOptions as minutes } from '@/shared/components/ui/TimePickerPanel';

const hours = clockOptions(24);

export default function ReminderTimeDropdown({ value, onConfirm, title, emptyLabel, ...controls }: DropdownControls & {
  value: string; onConfirm: (time: string) => void; title?: string; emptyLabel?: string;
}) {
  const tr = useTranslation();
  const [hour, setHour] = useState(value.slice(0, 2));
  const [minute, setMinute] = useState(value.slice(3));
  const open = () => {
    const now = new Date();
    setHour(value ? value.slice(0, 2) : hours[now.getHours()]);
    setMinute(value ? value.slice(3) : minutes[now.getMinutes()]);
    controls.onOpen();
  };
  return <DropdownRow {...controls} onOpen={open} title={title ?? tr('提醒时间')} value={value || emptyLabel || ''} edgeAligned>
    {anchor => <AnchoredMenu anchor={anchor} count={6} preferredWidth={228} scroll={false}
      inline={Platform.OS === 'ios'} onClose={controls.onClose}>
      {rowHeight => <TimePickerPanel rowHeight={rowHeight}
        first={{ label: tr('小时'), values: hours, value: hour, select: setHour }}
        second={{ label: tr('分钟'), values: minutes, value: minute, select: setMinute }}
        secondary={emptyLabel ? { label: emptyLabel, onPress: () => { onConfirm(''); controls.onClose(); } } : undefined}
        onConfirm={() => { onConfirm(hour + ':' + minute); controls.onClose(); }}/>}
    </AnchoredMenu>}
  </DropdownRow>;
}
