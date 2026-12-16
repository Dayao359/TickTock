import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { WidgetNavigation } from './navigation';

interface WidgetModule {
  takeNavigation(): WidgetNavigation | null;
  addListener(event: 'onNavigation', callback: () => void): { remove(): void };
  publish(owner: string, rows: string | null, language: string): Promise<void>;
  publishWorkspace?(owner: string, rows: string | null, groups: string | null, language: string): Promise<void>;
  refresh(owner: string, rows: string): Promise<void>;
  finish(owner: string, id: string, success: boolean): Promise<void>;
}

export const todayWidget = Platform.OS === 'android'
  ? requireOptionalNativeModule<WidgetModule>('TickTockTodayWidget') : null;
