import type { Ref } from 'react';

export interface GlassItem<K extends string = string> {
  id: K;
  title: string;
  icon?: string;
  destructive?: boolean;
  disabled?: boolean;
}

export interface GlassActionsHandle {
  open: (x: number, y: number) => void;
  track?: (phase: 'move' | 'end' | 'cancel', x: number, y: number) => void;
}

export interface GlassActionsProps<K extends string> {
  ref: Ref<GlassActionsHandle>;
  dark: boolean;
  items: GlassItem<K>[];
  onAction: (action: K) => void;
}
