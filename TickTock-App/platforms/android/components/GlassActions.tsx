import { useImperativeHandle, useRef, type Ref } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { GlassActionsProps, GlassItem } from '@/shared/components/ui/glassActionTypes';
import { showCardActions } from '@/shared/components/ui/showCardActions';

interface NativeHandle {
  open: (x: number, y: number, w: number, h: number) => Promise<void>;
}
interface NativeProps {
  ref: Ref<NativeHandle>;
  glass: boolean;
  style: StyleProp<ViewStyle>;
  pointerEvents: 'none';
  items: GlassItem[];
  alignment: 'center';
  colorScheme: 'light' | 'dark';
  triggerConfig: { morphOrigin: string };
  onItemSelect: (event: { nativeEvent: { id: string } }) => void;
}

const NativeGlass = requireOptionalNativeModule('GlassMenuAndroid')
  ? requireNativeView<NativeProps>('GlassMenuAndroid')
  : null;
const fromTouch = { morphOrigin: 'press' };
const anchorStyle: ViewStyle = { position: 'absolute', width: 1, height: 1 };

export function GlassActions<K extends string>({ items, ref, dark, onAction }: GlassActionsProps<K>) {
  const native = useRef<NativeHandle>(null);
  useImperativeHandle(ref, () => ({
    open(x, y) {
      if (native.current) {
        void native.current.open(x - 8, y - 8, 16, 16);
      } else {
        showCardActions(items, onAction);
      }
    },
  }), [items, onAction]);
  return NativeGlass ? (
    <NativeGlass
      ref={native}
      glass={false}
      pointerEvents="none"
      style={anchorStyle}
      items={items}
      alignment="center"
      colorScheme={dark ? 'dark' : 'light'}
      triggerConfig={fromTouch}
      onItemSelect={({ nativeEvent }) => {
        const item = items.find(i => i.id === nativeEvent.id && !i.disabled);
        if (item) onAction(item.id);
      }}
    />
  ) : null;
}
