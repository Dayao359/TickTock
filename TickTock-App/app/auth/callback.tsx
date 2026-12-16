import { useTranslation } from '@/shared/i18n';
import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { completeUacLogin, loginError, type Callback } from '@/features/auth/uac';
import { LoginStatus } from '@/features/auth/screens/LoginEntry';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useUIStore } from '@/state/ui/useUIStore';

export default function UacCallback() {
  const tr = useTranslation();
  const { state, code, iss, error } = useLocalSearchParams<Callback>();
  const loading = useAuthStore(s => s.loading);
  const ready = useUIStore(s => s.initialTaskFilter !== null);
  const router = useRouter();
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (loading || !ready) return;
    let active = true;
    completeUacLogin({ state, code, iss, error }).then(() => {
      if (active) router.replace('/' + useUIStore.getState().startPage as '/tasks');
    }).catch(e => { if (active) setMessage(loginError(e)); });
    return () => { active = false; };
  }, [loading, ready, state, code, iss, error, router]);
  return <LoginStatus message={message || tr("正在打开你的工作区…")} action={message ? tr("返回登录") : undefined}
    onPress={() => router.replace('/(auth)/login')} />;
}
