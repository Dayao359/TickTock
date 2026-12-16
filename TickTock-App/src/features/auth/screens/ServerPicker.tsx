import { useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import KeyboardSafeScrollView from '@/shared/components/ui/KeyboardSafeScrollView';
import { activeServer, serverUnavailable } from '@/shared/config/server';
import { useTranslation } from '@/shared/i18n';
import { useAuthStore } from '@/state/auth/useAuthStore';

export default function ServerPicker({ close }: { close: () => void }) {
  const tr = useTranslation();
  const { top } = useSafeAreaInsets();
  const [value, setValue] = useState(serverUnavailable() ? '' : activeServer().api);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  async function save(address: string | null) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await useAuthStore.getState().switchServer(address);
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('保存服务器地址失败，请重试。'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <KeyboardSafeScrollView containerStyle={{ backgroundColor: '#FFFFFF' }} contentContainerStyle={{ paddingTop: top }}>
      <View className="flex-1 justify-center px-8 py-6">
        <Text className="text-2xl font-bold text-gray-800">{tr('同步服务器')}</Text>
        <Text className="mt-3 mb-5 text-sm leading-5 text-gray-600">
          {tr('请只连接你信任的站点。切换将清除登录信息，保留本地档案，不会自动上传。')}
        </Text>
        <TextInput
          accessibilityLabel={tr('服务器地址')}
          autoCorrect={false}
          autoCapitalize="none"
          autoComplete="off"
          keyboardType="url"
          value={value}
          maxLength={300}
          onChangeText={setValue}
          editable={!busy}
          placeholder="https://ticktock.example.com"
          placeholderTextColor="#9CA3AF"
          className="rounded-xl border border-gray-300 bg-gray-50 px-4 py-3 text-base text-gray-800"
        />
        <Text className="mt-2 text-sm text-gray-500">{tr('验证仅请求 /api/v1/health，不发送登录信息。')}</Text>
        {!!error && <Text accessibilityLiveRegion="polite" className="mt-3 text-sm text-red-700">{error}</Text>}
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save(value)}
          className="mt-6 items-center rounded-xl bg-blue-600 p-4">
          <Text className="font-semibold text-white">{busy ? tr('处理中…') : tr('验证并切换')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void save(null)}
          className="mt-2 min-h-11 items-center justify-center">
          <Text className="text-blue-600">{tr('恢复安装包默认地址')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={close} className="min-h-11 items-center justify-center">
          <Text className="text-gray-600">{tr('取消')}</Text>
        </Pressable>
      </View>
    </KeyboardSafeScrollView>
  );
}
