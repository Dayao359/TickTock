import { Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useUIStore } from '@/state/ui/useUIStore';
import { useTranslation } from '@/shared/i18n';

export function SelectAll({ checked, onPress, group, disabled }: {
  checked: boolean; onPress: () => void; group?: string; disabled?: boolean;
}) {
  const dark = useUIStore(s => s.isDark);
  const tr = useTranslation();
  const label = tr(checked ? '取消全选' : '全选');
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} disabled={disabled}
    accessibilityLabel={group ? label + ' ' + group : label} onPress={onPress}
    style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}>
    <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={dark ? '#8FB6FF' : '#2765DB'} />
  </Pressable>;
}
