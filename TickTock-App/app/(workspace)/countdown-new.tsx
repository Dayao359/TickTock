import { Redirect, useLocalSearchParams } from 'expo-router';
import type { CountdownInitial } from '@/features/countdown/screens/NewCountdown';

export default function CountdownEditorLink() {
  const initial = useLocalSearchParams<CountdownInitial>();
  return <Redirect href={{ pathname: '/countdown', params: { ...initial, editor: 'open' } }} />;
}
