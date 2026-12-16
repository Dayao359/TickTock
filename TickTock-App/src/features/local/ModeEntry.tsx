import { useTranslation } from '@/shared/i18n';
import { useContext, useRef } from 'react';
import { useNavigation, useRouter } from 'expo-router';
import { Text, Pressable, Platform } from 'react-native';
import { showDialog } from '@/shared/components/ui/AppDialog';
import { consentPrompt, useAuthStore } from '@/state/auth/useAuthStore';
import { LocalUsersEntryContext, readLocalUsersEntry } from './LocalUsersEntry';

export function ModeEntry({ busy }: { busy: boolean }) {
  const tr = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const entry = useContext(LocalUsersEntryContext);
  const opening = useRef(false);
  const accepted = useAuthStore(s => s.privacyAccepted);
  if (Platform.OS === 'web') return null;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={async () => {
        if (!accepted) return showDialog(tr("隐私政策"), tr(consentPrompt));
        if (opening.current) return;
        opening.current = true;
        try {
          const ready = await readLocalUsersEntry();
          if (!navigation.isFocused() || !useAuthStore.getState().privacyAccepted) return;
          if (entry) entry.current = ready;
          router.navigate('/(auth)/local-users');
        } finally {
          opening.current = false;
        }
      }}
      className="self-center min-h-11 justify-center px-4"
    >
      <Text className="text-sm text-blue-600">{tr("进入本地模式")}</Text>
    </Pressable>
  );
}
