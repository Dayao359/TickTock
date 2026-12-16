import { useTranslation } from '@/shared/i18n';
import { Linking, View, Text, Pressable } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Transition from 'react-native-screen-transitions';
import { appVersion } from '@/features/settings/mobileUpdates';

export const aboutPrivacyBoundary = 'about-privacy';

export default function AboutScreen() {
  const tr = useTranslation();
  return (
    <View className="flex-1 bg-gray-50">
      <Stack.Screen options={{ headerShown: true, title: tr("关于") }} />

      <AboutContent />
    </View>
  );
}

export function AboutContent({
  isDark = false,
  inDrawer = false,
}: {
  isDark?: boolean;
  inDrawer?: boolean;
}) {
  const tr = useTranslation();
  const router = useRouter();
  const source = process.env.EXPO_PUBLIC_SOURCE_URL?.trim();
  const privacyRow = (
    <View className="flex-row items-center gap-3 px-4 py-4">
      <Ionicons name="document-text-outline" size={20} color={isDark ? '#CBD5E1' : '#64748B'} />
      <Text className="flex-1 text-base" style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}>
        {tr("隐私政策")}
      </Text>
      <Ionicons name="chevron-forward" size={18} color="#9CA3AF" />
    </View>
  );
  const rowProps = {
    accessibilityRole: 'button' as const,
    accessibilityLabel: tr("隐私政策"),
    style: { borderRadius: 16, backgroundColor: isDark ? '#283445' : '#F3F5F8' },
  };
  return (
    <>
      <View className="items-center py-6">
        <View
          className="w-20 h-20 rounded-2xl bg-blue-500 items-center justify-center"
          style={{
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.2,
            shadowRadius: 8,
            elevation: 8,
          }}
        >
          <Ionicons name="time-outline" size={40} color="white" />
        </View>
        <Text className="text-2xl font-bold mt-4" style={{ color: isDark ? '#F3F4F6' : '#1F2937' }}>
          TickTock
        </Text>
        <Text className="text-gray-400">{`v${appVersion}`}</Text>
        <Text className="text-gray-500 text-center mt-2">{tr("专注效率，掌控时间")}</Text>
      </View>

      {inDrawer ? (
        <Transition.Boundary
          id={aboutPrivacyBoundary}
          {...rowProps}
          onPress={() => router.push('/settings/privacy')}
        >
          {privacyRow}
        </Transition.Boundary>
      ) : (
        <Pressable {...rowProps} onPress={() => router.push('/privacy')}>
          {privacyRow}
        </Pressable>
      )}
      <View className="items-center py-4">
        {source && /^https:\/\//i.test(source) && (
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(source)}>
            <Text className="py-3 text-blue-500 underline">查看本版本源码与许可</Text>
          </Pressable>
        )}
        <Text className="text-gray-300 text-sm">© 2025 TickTock</Text>
      </View>
    </>
  );
}
