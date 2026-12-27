import { Platform } from 'react-native';
import * as ExpoSecureStore from 'expo-secure-store';

import { serverKey, serverUnavailable } from '@/shared/config/server';
import type { User } from '@/shared/types';

const secureStore = Platform.OS === 'web' ? null : ExpoSecureStore;

// Web fallback using localStorage
const webStorage = {
  getItemAsync: async (key: string): Promise<string | null> => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItemAsync: async (key: string, value: string): Promise<void> => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // localStorage can be unavailable in restricted browser contexts.
    }
  },
  deleteItemAsync: async (key: string): Promise<void> => {
    try {
      localStorage.removeItem(key);
    } catch {
      // localStorage can be unavailable in restricted browser contexts.
    }
  },
};

const store = secureStore || webStorage;
// Compatibility for online accounts whose server still returns only title, date and color.
const annualKey = (owner: string, id: string) =>
  'ticktock_annual_' + encodeURIComponent(JSON.stringify([owner, id])).replace(/[^a-zA-Z0-9._-]/g, '_');
export const loadAnnualFallback = (owner: string, id: string) => store.getItemAsync(annualKey(owner, id));
export const saveAnnualFallback = (owner: string, id: string, value: string | null) =>
  value === null ? store.deleteItemAsync(annualKey(owner, id)) : store.setItemAsync(annualKey(owner, id), value);
export const getAppLanguage = () => store.getItemAsync('ticktock_language');
export const saveAppLanguage = (value: 'zh' | 'en') => store.setItemAsync('ticktock_language', value);

// Updates apply to the installation, independently of the active workspace.
const UPDATE_REMINDER_KEY = 'ticktock_update_postponed';
export const getUpdateReminder = () => store.getItemAsync(UPDATE_REMINDER_KEY);
export const saveUpdateReminder = (value: string) => store.setItemAsync(UPDATE_REMINDER_KEY, value);

const PRIVACY_KEY = 'ticktock_privacy_accepted';
export const getPrivacyConsent = async () => (await store.getItemAsync(PRIVACY_KEY)) === 'true';
export const savePrivacyConsent = (accepted: boolean) => store.setItemAsync(PRIVACY_KEY, String(accepted));

export const getAutoLogin=()=>store.getItemAsync('ticktock_auto_login');
export const setAutoLogin=(value:boolean)=>store.setItemAsync('ticktock_auto_login',String(value));
const RESUME_KEY = 'ticktock_resume_workspace';
export const getResumePoint = () => store.getItemAsync(RESUME_KEY);
export const setResumePoint = (value: string | null) => value === null ? store.deleteItemAsync(RESUME_KEY) : store.setItemAsync(RESUME_KEY, value);
const START_PAGE_KEY = 'ticktock_start_page';
export const getStartPage = () => store.getItemAsync(START_PAGE_KEY);
export const saveStartPage = (page: string) => store.setItemAsync(START_PAGE_KEY, page);

const TASK_START_KEY = 'ticktock_task_start';
export const getTaskStart = () => store.getItemAsync(TASK_START_KEY);
export const saveTaskStart = (filter: string) => store.setItemAsync(TASK_START_KEY, filter);

const focusKey = (owner: string) =>
  'focus_prefs_' + owner.replace(/[^a-zA-Z0-9.-]/g, c => '_' + c.charCodeAt(0).toString(16) + '_');
export const loadFocusPreferences = (owner: string) => store.getItemAsync(focusKey(owner));
export const saveFocusPreferences = (owner: string, value: string) => store.setItemAsync(focusKey(owner), value);

// SecureStore keys have a limited character set, including when an account only supplies an email.
const listNameKey = (account: string) =>
  'ticktock_default_list.' + account.replace(/[^a-zA-Z0-9.-]/g, c => '_' + c.charCodeAt(0).toString(16) + '_');
export const readListName = (account: string) => store.getItemAsync(listNameKey(account));
export const saveListName = (account: string, name: string) => store.setItemAsync(listNameKey(account), name);

const TOKEN_KEYS = {
  ACCESS: 'user_access_token',
  REFRESH: 'user_refresh_token',
  AUTH: 'ticktock_auth',
  REMEMBER: 'ticktock_remember_credentials',
} as const;

// Never guess which server issued a legacy credential. Store and rotate the
// token pair atomically, including the API, socket and pinned login authority.
async function readBound<T>(key: string): Promise<T | null> {
  const server = serverKey();
  const raw = await store.getItemAsync(key);
  if (!raw || serverUnavailable() || serverKey() !== server) return null;
  try {
    const record = JSON.parse(raw);
    return record?.server === server ? record.value : null;
  } catch {
    return null;
  }
}

function saveBound(key: string, value: unknown) {
  return store.setItemAsync(key, JSON.stringify({ server: serverKey(), value }));
}

export const getTokens = () => readBound<{ accessToken: string; refreshToken?: string }>(TOKEN_KEYS.ACCESS);
export const getAccessToken = async () => (await getTokens())?.accessToken ?? null;

export async function setAccessToken(accessToken: string, refreshToken?: string): Promise<void> {
  await saveBound(TOKEN_KEYS.ACCESS, { accessToken, refreshToken });
}

export const UAC_PENDING = 'ticktock_uac_transaction';

export async function clearServerState() {
  await clearTokens();
  await store.deleteItemAsync(TOKEN_KEYS.REMEMBER);
  await store.deleteItemAsync('ticktock_auto_login');
  await store.deleteItemAsync(UAC_PENDING);
}

export async function clearTokens(): Promise<void> {
  await setResumePoint(null);
  await store.deleteItemAsync(TOKEN_KEYS.ACCESS);
  await store.deleteItemAsync(TOKEN_KEYS.REFRESH);
  await store.deleteItemAsync(TOKEN_KEYS.AUTH);
}

export async function getAuthUser(): Promise<User | null> {
  try {
    return await readBound<User>(TOKEN_KEYS.AUTH);
  } catch {
    await store.deleteItemAsync(TOKEN_KEYS.AUTH);
    return null;
  }
}

export async function setAuthUser(user: User): Promise<void> {
  await saveBound(TOKEN_KEYS.AUTH, user);
}

export async function getSavedCredentials(): Promise<{ email: string; password: string } | null> {
  try {
    return await readBound<{ email: string; password: string }>(TOKEN_KEYS.REMEMBER);
  } catch {
    return null;
  }
}

export async function setSavedCredentials(
  email: string,
  password: string,
  remember: boolean,
): Promise<void> {
  if (remember) {
    await saveBound(TOKEN_KEYS.REMEMBER, { email, password });
  } else {
    await store.deleteItemAsync(TOKEN_KEYS.REMEMBER);
  }
}
