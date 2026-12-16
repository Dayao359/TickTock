import { useTranslation } from '@/shared/i18n';
import WorkspaceImage from '@/features/local/WorkspaceImage';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, View } from 'react-native';

import Transition from 'react-native-screen-transitions';
import { CARD_SHADOW } from '@/features/settings/components/settingsStyles';
import type { User } from '@/shared/types';

export const profileBoundary = 'drawer-profile';

interface ProfileCardProps {
  user: User | null;
  isDark: boolean;
  onPress: () => void;
}

export default function ProfileCard({ user, isDark, onPress }: ProfileCardProps) {
  const tr = useTranslation();
  return (
    <Transition.Boundary
      id={profileBoundary}
      accessibilityRole="button"
      accessibilityLabel={tr("编辑个人资料")}
      onPress={onPress}
      style={[
        CARD_SHADOW,
        {
          borderRadius: 16,
          padding: 16,
          marginBottom: 24,
          backgroundColor: isDark ? '#1F2937' : '#FFFFFF',
        },
      ]}
    >
      <View className="flex-row items-center">
        <View className="w-14 h-14 bg-blue-100 rounded-full items-center justify-center overflow-hidden">
          {user?.avatar ? (
            <WorkspaceImage uri={user.avatar} className="w-14 h-14" resizeMode="cover" />
          ) : (
            <Text className="text-blue-600 text-xl font-bold uppercase">
              {user?.name?.charAt(0) || '?'}
            </Text>
          )}
        </View>
        <View className="ml-3 flex-1 min-w-0">
          <Text
            className="text-lg font-bold"
            style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}
            numberOfLines={1}
          >
            {user?.name || tr("未知用户")}
          </Text>
          <Text className="text-sm text-gray-500" numberOfLines={1}>
            {user?.email || ''}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
      </View>
    </Transition.Boundary>
  );
}
