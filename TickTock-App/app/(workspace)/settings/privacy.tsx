import { useTranslation } from '@/shared/i18n';
import PrivacyScreen from '@/features/settings/components/PrivacyScreen';
import SettingsPage from '@/features/settings/components/SettingsPage';

export default function WorkspacePrivacy() {
  const tr = useTranslation();
  return (
    <SettingsPage title={tr("隐私政策 / Privacy")}>
      <PrivacyScreen />
    </SettingsPage>
  );
}
