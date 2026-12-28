import { useEffect, useRef, type ReactNode } from 'react';
import { View, TextInput, Pressable, StyleSheet } from 'react-native';
import Animated, { FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';

type TaskSearchProps = {
  value: string;
  onChangeText: (text: string) => void;
  active?: boolean;
  accessibilityLabel?: string;
  toolbar?: ReactNode;
};

export default function TaskSearch({
  value, onChangeText, active = true, accessibilityLabel, toolbar,
}: TaskSearchProps) {
  const tr = useTranslation();
  const isDark = useUIStore(s => s.isDark);
  const reduce = useReducedMotion();
  const inputRef = useRef<TextInput>(null);
  useEffect(() => {
    if (!active && inputRef.current?.isFocused()) inputRef.current.blur();
  }, [active]);
  const placeholder = tr('搜索任务…');
  const muted = isDark ? '#9CA3AF' : '#8793A5';
  const field = (
    <View style={styles.row}>
      <View pointerEvents="none" style={[styles.pill, {
        backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
        borderColor: isDark ? '#374151' : '#DDE3EA',
        boxShadow: isDark ? '0px 2px 8px rgba(0,0,0,0.3)' : '0px 2px 8px rgba(0,0,0,0.08)',
      }]}>
        <Ionicons name="search-outline" size={18} color={muted} />
      </View>
      <TextInput
        ref={inputRef}
        style={[styles.input, { color: isDark ? '#E5E7EB' : '#1F2937', paddingRight: value ? 0 : 14 }]}
        accessibilityLabel={accessibilityLabel ?? placeholder}
        placeholder={placeholder}
        placeholderTextColor={muted}
        value={value}
        onChangeText={onChangeText}
        returnKeyType="search"
      />
      {value.length > 0 && (
        <Pressable style={styles.clear} accessibilityRole="button" accessibilityLabel={tr('清除搜索')}
          onPress={() => onChangeText('')}>
          <Ionicons name="close-circle" size={18} color={muted} />
        </Pressable>
      )}
    </View>
  );
  return (
    <View style={styles.header}>
      <Animated.View key={toolbar ? 'selection' : 'search'}
        entering={!reduce && active ? FadeInDown.duration(185).withInitialValues({ transform: [{ translateY: 5 }] }) : undefined}
        exiting={!reduce && active ? FadeOut.duration(115) : undefined}>
        {toolbar || field}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingBottom: 7, zIndex: 1 },
  row: { flexDirection: 'row', marginHorizontal: 16, marginTop: 4, marginBottom: 1 },
  // Keep a 44 dp touch target around the 40 dp field. Larger text can grow the whole row.
  pill: {
    position: 'absolute', left: 0, right: 0, top: 2, bottom: 2,
    justifyContent: 'center', paddingLeft: 13, borderRadius: 999, borderWidth: 1,
  },
  input: {
    flex: 1, minWidth: 0, minHeight: 44, paddingLeft: 40, paddingVertical: 0,
    fontSize: 14, textAlignVertical: 'center', includeFontPadding: false,
  },
  clear: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
