import { Keyboard, type StyleProp, type ViewStyle } from 'react-native';
import SettingsDropdown, { type DropdownControls } from '@/features/settings/components/SettingsDropdown';
import { useTranslation } from '@/shared/i18n';
import type { Priority } from '@/shared/types';

const labels: Record<Priority, string> = { high: '高', medium: '中', low: '低', none: '无' };

export default function TaskPriorityDropdown({ priority, setPriority, ...controls }: DropdownControls & {
  priority: Priority; setPriority: (value: Priority) => void; disabled?: boolean; fieldStyle?: StyleProp<ViewStyle>;
}) {
  const tr = useTranslation();
  return <SettingsDropdown {...controls} edgeAligned title={tr('优先级')} value={tr(labels[priority])}
    onOpen={() => { Keyboard.dismiss(); controls.onOpen(); }}
    options={(Object.keys(labels) as Priority[]).map(key => ({
      key, label: tr(labels[key]), checked: key === priority, icon: 'flag-outline', onSelect: () => setPriority(key),
    }))}/>;
}
