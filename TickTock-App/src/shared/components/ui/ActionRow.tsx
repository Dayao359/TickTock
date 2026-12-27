import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useUIStore } from '@/state/ui/useUIStore';

type Action = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
};

type ActionRowProps = {
  primary: Action;
  secondary?: Action;
  color?: string;
  danger?: boolean;
  style?: StyleProp<ViewStyle>;
  dark?: boolean;
};

// Dialogs with more than two choices stack individual actions instead of compressing a row.
export function ActionButton({ action, dark, neutral, color, danger, inRow }: {
  action: Action;
  dark: boolean;
  neutral?: boolean;
  color?: string;
  danger?: boolean;
  inRow?: boolean;
}) {
  const backgroundColor = neutral ? (dark ? '#374151' : '#EDF0F4') : danger ? '#C52F3E' : color ?? '#2563EB';
  const ink = neutral ? (dark ? '#F3F4F6' : '#1F2937') : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.accessibilityLabel ?? action.label}
      accessibilityState={{ disabled: !!action.disabled }}
      disabled={action.disabled}
      onPress={action.onPress}
      android_ripple={{ color: neutral && !dark ? '#D8DFE8' : '#FFFFFF30' }}
      style={[
        styles.button, inRow && styles.equal,
        { backgroundColor, opacity: action.disabled ? 0.48 : 1 },
      ]}
    >
      <Text adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={2}
        style={[styles.label, { color: ink, fontWeight: neutral ? '500' : '600' }]}>
        {action.label}
      </Text>
    </Pressable>
  );
}

export function ActionRow({ primary, secondary, color, danger, style, dark }: ActionRowProps) {
  const themeDark = useUIStore(s => s.isDark);
  const isDark = dark ?? themeDark;
  return (
    <View style={[styles.row, style]}>
      {secondary && <ActionButton action={secondary} dark={isDark} neutral inRow />}
      <ActionButton action={primary} dark={isDark} color={color} danger={danger} inRow />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'stretch' },
  equal: { flex: 1, minWidth: 0 },
  button: {
    minHeight: 46, paddingHorizontal: 7, paddingVertical: 8, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  label: { textAlign: 'center', fontSize: 15 },
});
