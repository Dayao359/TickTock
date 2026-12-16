import { t as tr } from '@/shared/i18n';
import { showDialog } from './AppDialog';
import type { GlassItem } from './glassActionTypes';

export function showCardActions<K extends string>(items: GlassItem<K>[], onAction: (id: K) => void) {
  showDialog(tr("卡片操作"), undefined, [
    ...items.filter(item => !item.disabled).map(item => ({
      text: item.title,
      style: item.destructive ? 'destructive' as const : 'default' as const,
      onPress: () => onAction(item.id),
    })),
    { text: tr("取消"), style: 'cancel' },
  ]);
}
