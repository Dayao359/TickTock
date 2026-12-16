import { useTranslation } from '@/shared/i18n';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, Text, View } from 'react-native';
import { getLoginProvider, loginError, openUacLogin } from '../uac';
import { useUIStore } from '@/state/ui/useUIStore';

const NativeMode = createContext(false);
export const useNativeUac = () => useContext(NativeMode);
export function LoginStatus({ message, action, onPress, dark = false }: { message: string; action?: string; onPress?: () => void; dark?: boolean }) {
  const tr = useTranslation();
  return <View className={`flex-1 justify-center px-8 ${dark ? 'bg-gray-900' : 'bg-white'}`}>
    <Text className="mb-3 text-base font-semibold text-blue-600">TickTock</Text>
    <Text className={`mb-3 text-3xl font-semibold ${dark ? 'text-gray-100' : 'text-gray-900'}`}>{tr("登录工作区")}</Text>
    <Text accessibilityLiveRegion="polite" className={`mb-6 text-base ${dark ? 'text-gray-300' : 'text-gray-600'}`}>{message}</Text>
    {action ? <Pressable accessibilityRole="button" onPress={onPress} className="items-center rounded-xl bg-blue-600 p-4">
      <Text className="font-semibold text-white">{action}</Text>
    </Pressable> : <ActivityIndicator color="#2563EB" />}
  </View>;
}

export function LoginEntry({ children, inWorkspace = false }: { children: ReactNode; inWorkspace?: boolean }) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark) && inWorkspace;
  const [mode, setMode] = useState<'local' | 'uac'>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    let opened = false;
    let leftApp = false;
    const subscription = AppState.addEventListener('change', state => {
      if (opened && state === 'background') leftApp = true;
      if (leftApp && state === 'active' && active) setError(tr("登录尚未完成。"));
    });
    async function connect() {
      try {
        const provider = await getLoginProvider();
        if (!active) return;
        setMode(provider.mode);
        if (provider.mode === 'uac' && Platform.OS === 'web') {
          opened = true;
          await openUacLogin();
        }
      } catch (e) { if (active) setError(loginError(e)); }
    }
    void connect();
    return () => { active = false; subscription.remove(); };
  }, [tr, attempt]);
  if (mode === 'uac' && Platform.OS !== 'web') return <NativeMode.Provider value>{children}</NativeMode.Provider>;
  if (mode === 'local') return <>{children}</>;
  if (!error) return <View className={`flex-1 items-center justify-center ${dark ? 'bg-gray-900' : 'bg-white'}`}>
    <ActivityIndicator accessibilityLabel={tr("正在打开登录页")} color="#2563EB" />
  </View>;
  return <LoginStatus dark={dark} message={error} action={tr("重新登录")} onPress={() => {
    setError('');
    setAttempt(value => value + 1);
  }} />;
}
