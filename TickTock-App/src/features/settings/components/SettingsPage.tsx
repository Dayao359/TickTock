import { useTranslation } from '@/shared/i18n';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUIStore } from '@/state/ui/useUIStore';

export default function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  const tr = useTranslation();
  const router = useRouter();
  const dark = useUIStore((s) => s.isDark);
  const ink = dark ? '#F3F4F6' : '#1F2937';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: dark ? '#111827' : '#FFFFFF' }}>
      <View style={{ height: 48, justifyContent: 'center', alignItems: 'center' }}>
        <Text accessibilityRole="header" style={{ color: ink, fontSize: 17, fontWeight: '600' }}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("返回")}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          className={dark ? 'active:bg-gray-700' : 'active:bg-gray-100'}
          style={{ position: 'absolute', left: 4, padding: 10, borderRadius: 22 }}
        >
          <Ionicons name="chevron-back" size={24} color={ink} />
        </Pressable>
      </View>
      {children}
    </SafeAreaView>
  );
}
