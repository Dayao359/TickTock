import { useTranslation } from '@/shared/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';

import BottomSheet from '@/shared/components/ui/BottomSheet';

export type ThemeMode = 'light' | 'dark' | 'system';

interface ThemeSheetProps {
  isOpen: boolean;
  isDark: boolean;
  theme: ThemeMode;
  onClose: () => void;
  onSelect: (theme: ThemeMode) => void;
}

const THEME_OPTIONS = [
  { key: 'light', icon: 'sunny', label: '浅色模式', description: '始终使用浅色外观' },
  { key: 'dark', icon: 'moon', label: '深色模式', description: '始终使用深色外观' },
  { key: 'system', icon: 'sunny-outline', label: '跟随系统', description: '自动切换浅色/深色' },
] as const;

export default function ThemeSheet({ isOpen, isDark, theme, onClose, onSelect }: ThemeSheetProps) {
  const tr = useTranslation();
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose}>
      <View className="px-0 pt-2 pb-6">
        <Text className="text-lg font-bold mb-4" style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}>
          {tr("选择主题")}
        </Text>
        {THEME_OPTIONS.map((item) => {
          const selected = theme === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => onSelect(item.key)}
              className="flex-row items-center px-4 py-3.5 rounded-2xl mb-2"
              style={{
                backgroundColor: selected
                  ? isDark
                    ? '#1E3A5F'
                    : '#EFF6FF'
                  : isDark
                    ? '#1F2937'
                    : '#F9FAFB',
              }}
            >
              <Ionicons
                name={item.icon}
                size={18}
                color={selected ? '#3B82F6' : isDark ? '#9CA3AF' : '#6B7280'}
              />
              <View className="ml-3 flex-1">
                <Text
                  style={{
                    color: selected ? '#3B82F6' : isDark ? '#E5E7EB' : '#1F2937',
                    fontWeight: selected ? '500' : '400',
                    fontSize: 16,
                  }}
                >
                  {tr(item.label)}
                </Text>
                <Text className="text-xs mt-0.5" style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}>
                  {tr(item.description)}
                </Text>
              </View>
              {selected ? <Ionicons name="checkmark-circle" size={20} color="#3B82F6" /> : null}
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}
