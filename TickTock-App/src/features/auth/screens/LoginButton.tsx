import { useTranslation } from '@/shared/i18n';
import { ActivityIndicator, Pressable, Text } from 'react-native';

export function LoginButton({ busy, disabled, onPress }: {
  busy: boolean; disabled: boolean; onPress: () => void;
}) {
  const tr = useTranslation();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={tr("登录")} disabled={disabled}
      accessibilityState={{ disabled, busy }}
      className={`py-4 rounded-xl items-center mb-4 ${disabled ? 'bg-blue-300' : 'bg-blue-500'}`}
      onPress={onPress}>
      {busy ? <ActivityIndicator size={24} color="#ffffff" /> : <Text className="text-white text-lg font-bold">{tr("登录")}</Text>}
    </Pressable>
  );
}
