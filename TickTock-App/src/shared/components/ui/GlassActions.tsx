import { useImperativeHandle } from 'react';
import { showCardActions } from './showCardActions';
import type { GlassActionsProps } from './glassActionTypes';

export function GlassActions<K extends string>({ ref, items, onAction }: GlassActionsProps<K>) {
  useImperativeHandle(ref, () => ({ open: () => showCardActions(items, onAction) }), [items, onAction]);
  return null;
}
