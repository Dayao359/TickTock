import { createContext, useCallback, useContext } from 'react';
import { BackHandler } from 'react-native';
import { useFocusEffect } from 'expo-router';

// Inline dialogs share the activity with the task page. Suspend both the JS
// listener and Android's native predictive back callback without leaving the page.
export const TaskOverlayOpen = createContext(false);

export function useTaskBack(enabled: boolean, onBack: () => void) {
  const covered = useContext(TaskOverlayOpen);
  const listening = enabled && !covered;
  useFocusEffect(useCallback(() => {
    if (!listening) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  }, [listening, onBack]));
  return listening;
}
