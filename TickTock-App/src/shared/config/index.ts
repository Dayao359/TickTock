import { Platform } from 'react-native';

const DEV_API_BASE_URL = Platform.OS === 'android'
  ? 'http://10.0.2.2:11100/api/v1'
  : 'http://localhost:11100/api/v1';

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

export const API_BASE_URL = trimTrailingSlash(
  process.env.EXPO_PUBLIC_API_BASE_URL?.trim() || DEV_API_BASE_URL,
);

export const SOCKET_URL = trimTrailingSlash(
  process.env.EXPO_PUBLIC_SOCKET_URL?.trim() || API_BASE_URL.replace(/\/api\/v1\/?$/, ''),
);

export const APP_NAME = 'TickTock';
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL?.trim() || '';
export const SHARE_URL = process.env.EXPO_PUBLIC_SHARE_URL?.trim() || '';
