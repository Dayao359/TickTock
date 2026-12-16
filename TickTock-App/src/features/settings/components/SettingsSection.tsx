import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, Text, View } from 'react-native';
import Transition from 'react-native-screen-transitions';

import { CARD_SHADOW } from '@/features/settings/components/settingsStyles';

const BoundaryRow = Transition.createBoundaryComponent(Pressable);
export const settingsBoundary = 'drawer-settings';
export const passwordBoundary = 'drawer-change-password';

export interface SettingsMenuItem {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress: () => void;
  boundaryId?: string;
}

interface SettingsSectionProps {
  title: string;
  items: SettingsMenuItem[];
  isDark: boolean;
}

export default function SettingsSection({ title, items, isDark }: SettingsSectionProps) {
  return (
    <>
      <Text
        className="text-xs font-medium uppercase tracking-wider mb-3 ml-1"
        style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}
      >
        {title}
      </Text>
      <View
        className="rounded-2xl mb-6 overflow-hidden"
        style={[CARD_SHADOW, { backgroundColor: isDark ? '#1F2937' : '#FFFFFF' }]}
      >
        {items.map((item, index) => {
          const rowProps = {
            onPress: item.onPress,
            accessibilityRole: 'button' as const,
            accessibilityLabel: [item.label, item.value].filter(Boolean).join('，'),
            style:
              index < items.length - 1
                ? { borderBottomWidth: 1, borderBottomColor: isDark ? '#374151' : '#F3F4F6' }
                : undefined,
          };
          const content = (
            <View className="flex-row items-center px-5 py-4">
              <Ionicons name={item.icon} size={20} color={isDark ? '#9CA3AF' : '#6B7280'} />
              <Text className="ml-3 flex-1" style={{ color: isDark ? '#E5E7EB' : '#1F2937' }}>
                {item.label}
              </Text>
              {item.value ? (
                <Text className="text-sm mr-1" style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}>
                  {item.value}
                </Text>
              ) : null}
              <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
            </View>
          );
          return item.boundaryId ? (
            <BoundaryRow key={item.boundaryId} id={item.boundaryId} {...rowProps} className={isDark ? 'active:bg-gray-700' : 'active:bg-gray-100'}>
              {content}
            </BoundaryRow>
          ) : (
            <Pressable key={item.label} {...rowProps} className={isDark ? 'active:bg-gray-700' : 'active:bg-gray-100'}>
              {content}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}
