import { useTranslation } from '@/shared/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';

import BottomSheet from '@/shared/components/ui/BottomSheet';

import type { Language } from '@/shared/i18n';
export type { Language } from '@/shared/i18n';

interface LanguageSheetProps {
  isOpen: boolean;
  isDark: boolean;
  language: Language;
  onClose: () => void;
  onSelect: (language: Language) => void;
}

const LANGUAGE_OPTIONS = [
  { key: 'zh', label: '中文', description: '简体中文' },
  { key: 'en', label: 'English', description: 'English' },
] as const;

export default function LanguageSheet({
  isOpen,
  isDark,
  language,
  onClose,
  onSelect,
}: LanguageSheetProps) {
  const tr = useTranslation();
  return (
    <BottomSheet isOpen={isOpen} onClose={onClose}>
      <View className="px-0 pt-2 pb-6">
        <Text className="text-lg font-bold mb-4" style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}>
          {tr("选择语言")}
        </Text>
        {LANGUAGE_OPTIONS.map((item) => {
          const selected = language === item.key;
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
                name="language-outline"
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
                  {item.label}
                </Text>
                <Text className="text-xs mt-0.5" style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}>
                  {item.description}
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
