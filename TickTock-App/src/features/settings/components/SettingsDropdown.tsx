import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AnchoredMenu, type MenuAnchor } from '@/shared/components/ui/AnchoredMenu';
import { useUIStore } from '@/state/ui/useUIStore';

export interface DropdownOption {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  checked?: boolean;
  onSelect: () => void;
}

export interface DropdownControls {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}

type RowProps = DropdownControls & {
  title: string;
  value: string;
  disabled?: boolean;
  edgeAligned?: boolean;
  fieldStyle?: StyleProp<ViewStyle>;
};
type Props = RowProps & {
  options: DropdownOption[];
  menuWidth?: number;
  fitOptions?: boolean;
};

export function DropdownRow({
  title,
  value,
  disabled,
  edgeAligned,
  fieldStyle,
  open,
  onOpen,
  onClose,
  children,
}: RowProps & { children: (anchor: MenuAnchor) => ReactNode }) {
  const trigger = useRef<View>(null);
  const [anchor, setAnchor] = useState<MenuAnchor>();
  const dark = useUIStore((s) => s.isDark);
  const ink = dark ? '#F3F4F6' : '#1F2937';
  const muted = dark ? '#9CA3AF' : '#64748B';
  const measure = useCallback(() => {
    trigger.current?.measure((_left, _top, width, height, x, y) => {
      if (width && height) setAnchor({ right: x + width, top: y, bottom: y + height });
    });
  }, []);
  useEffect(() => {
    if (open) measure();
    else setAnchor(undefined);
  }, [open, measure]);
  return (
    <View ref={trigger} collapsable={false} onLayout={open ? measure : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityValue={{ text: value }}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={open ? onClose : onOpen}
        className={`flex-row items-center ${dark ? 'active:bg-gray-700' : 'active:bg-gray-100'}`}
        style={fieldStyle || { minHeight: 44, paddingHorizontal: edgeAligned ? 0 : 16, paddingVertical: edgeAligned ? 8 : 16 }}
      >
        {!fieldStyle && <Text className="flex-1 text-base" style={{ color: ink }}>
          {title}
        </Text>}
        <Text className="mr-2" style={{ color: fieldStyle ? ink : muted, flexShrink: 1, flexGrow: fieldStyle ? 1 : 0, maxWidth: fieldStyle ? undefined : '55%' }}>
          {value}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={muted} />
      </Pressable>
      {open && anchor && children(anchor)}
    </View>
  );
}

export default function SettingsDropdown({ options, menuWidth, fitOptions, ...row }: Props) {
  const dark = useUIStore((s) => s.isDark);
  const ink = dark ? '#F3F4F6' : '#1F2937';
  return <DropdownRow {...row}>
    {(anchor) => (
        <AnchoredMenu
          inline={Platform.OS === 'ios'}
          anchor={anchor}
          count={options.length}
          onClose={row.onClose}
          preferredWidth={menuWidth}
          fitOptions={fitOptions}
        >
          {(height) =>
            options.map((option) => {
              const color = option.checked ? (dark ? '#79ACFF' : '#2563EB') : ink;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole={option.checked === undefined ? 'button' : 'radio'}
                  className={dark ? 'active:bg-gray-700' : 'active:bg-gray-100'}
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked: option.checked }}
                  onPress={() => {
                    row.onClose();
                    option.onSelect();
                  }}
                  style={{
                    height,
                    paddingHorizontal: 16,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <Ionicons name={option.icon} size={20} color={color} />
                  <Text
                    numberOfLines={2}
                    style={{
                      flex: 1,
                      fontSize: 16,
                      fontWeight: option.checked ? '600' : '400',
                      color,
                    }}
                  >
                    {option.label}
                  </Text>
                  {option.checked && <Ionicons name="checkmark" size={21} color={color} />}
                </Pressable>
              );
            })
          }
        </AnchoredMenu>
    )}
  </DropdownRow>;
}
