import 'expo-router/entry';
import { AppRegistry, Platform } from 'react-native';

if (Platform.OS === 'android') {
  AppRegistry.registerHeadlessTask('TickTockTodayComplete', () => async (data) => {
    const { completeWidgetTask } = await import('./src/features/widget/background');
    await completeWidgetTask(data);
  });
}
