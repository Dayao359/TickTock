import { useState } from 'react';
import { AnchoredMenu, type MenuAnchor } from '@/shared/components/ui/AnchoredMenu';
import TimePickerPanel, { clockOptions, minuteOptions } from '@/shared/components/ui/TimePickerPanel';
import { useTranslation } from '@/shared/i18n';

const minutes = clockOptions(301);
const zero = ['00'];

export default function FocusDurationPicker({ anchor, duration, close, confirm }: {
  anchor: MenuAnchor; duration: number; close: () => void; confirm: (seconds: number) => void;
}) {
  const tr = useTranslation();
  const [minute, setMinute] = useState(minutes[Math.floor(duration / 60)]);
  const [second, setSecond] = useState(minuteOptions[duration % 60]);
  const total = Number(minute) * 60 + Number(second);
  return <AnchoredMenu anchor={anchor} onClose={close} count={6} preferredWidth={228} scroll={false}>
    {rowHeight => <TimePickerPanel rowHeight={rowHeight}
      first={{ label: tr('分钟'), values: minutes, value: minute, select: value => {
        setMinute(value);
        if (value === '300') setSecond('00');
      } }}
      second={{ label: tr('秒数'), values: minute === '300' ? zero : minuteOptions, value: second, select: setSecond }}
      valid={total > 0 && total <= 18_000} secondary={{ label: tr('取消'), onPress: close }}
      onConfirm={() => { confirm(total); close(); }}/>
    }
  </AnchoredMenu>;
}
