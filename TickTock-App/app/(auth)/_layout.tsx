import { Stack } from 'expo-router';
import { useRef } from 'react';
import { Platform } from 'react-native';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { LocalUsersEntryContext, type LocalUsersEntry } from '@/features/local/LocalUsersEntry';

export default function AuthLayout() {
  const privacyAccepted = useAuthStore(s => s.privacyAccepted);
  const localUsersEntry = useRef<LocalUsersEntry | null>(null);
  return (
    <LocalUsersEntryContext.Provider value={localUsersEntry}>
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" options={{ contentStyle: { backgroundColor: '#FFFFFF' } }} />
      <Stack.Protected guard={privacyAccepted && Platform.OS !== 'web'}>
        <Stack.Screen name="local-users" options={{ animation: 'slide_from_right' }} />
      </Stack.Protected>
      <Stack.Screen name="register" />
      <Stack.Screen name="forgot-password" />
    </Stack>
    </LocalUsersEntryContext.Provider>
  );
}
