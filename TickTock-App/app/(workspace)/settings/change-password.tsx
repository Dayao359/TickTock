import { useTranslation } from '@/shared/i18n';
import { Redirect } from 'expo-router';
import { LoginEntry } from '@/features/auth/screens/LoginEntry';
import ForgotPasswordScreen from '@/features/auth/screens/ForgotPasswordScreen';
import { useAuthStore } from '@/state/auth/useAuthStore';
import SettingsPage from '@/features/settings/components/SettingsPage';

export default function ChangePassword() {
  const tr = useTranslation();
  const { user, isAuthenticated, localId } = useAuthStore();
  if (!isAuthenticated || localId || !user?.email) return <Redirect href="/" />;
  return (
    <SettingsPage title={tr("修改密码")}>
      <LoginEntry inWorkspace><ForgotPasswordScreen key={user.id} accountEmail={user.email} /></LoginEntry>
    </SettingsPage>
  );
}
