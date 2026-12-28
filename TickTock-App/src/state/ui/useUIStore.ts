import { localProfileId } from '@/features/local/context';
import { preferences, savePreference } from '@/features/local/database';
import { create } from 'zustand';
import { Appearance } from 'react-native';
import * as SecureStore from 'expo-secure-store';

import { getStartPage, getTaskStart, saveStartPage, saveTaskStart } from '@/shared/lib/storage';

export const taskStartLabels = {
  lists: '清单',
  today: '今日',
  trash: '回收站',
} as const;
export const startPages = {
  tasks: '任务',
  matrix: '矩阵',
  focus: '专注',
  countdown: '沙漏',
  stats: '统计',
} as const;
export type StartPage = keyof typeof startPages;
export type TaskStart = keyof typeof taskStartLabels;

// Old profiles and backups may still refer to the retired completed tab.
export function readTaskStart(value: unknown): TaskStart | undefined {
  if (value === 'lists' || value === 'today' || value === 'trash') return value;
  if (value === 'done') return 'today';
  return undefined;
}

type ThemeMode = 'light' | 'dark' | 'system';

interface UIState {
  startPage: StartPage;
  hasStartPagePreference: boolean;
  hasTaskStartPreference: boolean;
  pendingStartPage: StartPage | null;
  setStartPage: (page: StartPage) => Promise<void>;
  taskStart: TaskStart;
  initialTaskFilter: TaskStart | null;
  loadStartPreferences: () => Promise<void>;
  setTaskStart: (value: TaskStart) => Promise<void>;
  isSettingsOpen: boolean;
  theme: ThemeMode;
  isDark: boolean;

  setIsSettingsOpen: (isOpen: boolean) => void;
  setTheme: (theme: ThemeMode) => Promise<void>;
  loadTheme: () => Promise<void>;
}

const THEME_KEY = 'ticktock_theme';

function resolveIsDark(theme: ThemeMode): boolean {
  if (theme === 'dark') return true;
  if (theme === 'system') return Appearance.getColorScheme() === 'dark';
  return false;
}

export const useUIStore = create<UIState>((set) => ({
  startPage: 'tasks',
  hasStartPagePreference: false,
  hasTaskStartPreference: false,
  pendingStartPage: null,
  setStartPage: async (startPage) => {
    if (localProfileId) await savePreference(localProfileId, 'startPage', startPage);
    else await saveStartPage(startPage);
    set({ startPage, pendingStartPage: startPage, hasStartPagePreference: true });
  },
  taskStart: 'today',
  initialTaskFilter: null,
  loadStartPreferences: async () => {
    if (localProfileId) {
      const p = await preferences(localProfileId);
      const taskStart = readTaskStart(p.taskStart);
      set({
        taskStart: taskStart ?? 'today',
        initialTaskFilter: taskStart ?? 'today',
        startPage: p.startPage ?? 'tasks',
        hasStartPagePreference: !!p.startPage,
        hasTaskStartPreference: !!taskStart,
      });
      return;
    }
    const [raw, page] = await Promise.all([
      getTaskStart().catch(() => null),
      getStartPage().catch(() => null),
    ]);
    const startPage =
      page && Object.prototype.hasOwnProperty.call(startPages, page)
        ? (page as StartPage)
        : 'tasks';
    const taskStart = readTaskStart(raw);
    const saved = taskStart ?? 'today';
    set({ startPage, taskStart: saved, initialTaskFilter: saved,
      hasStartPagePreference: page === startPage, hasTaskStartPreference: !!taskStart });
  },
  setTaskStart: async (taskStart) => {
    if (localProfileId) await savePreference(localProfileId, 'taskStart', taskStart);
    else await saveTaskStart(taskStart);
    set({ taskStart, initialTaskFilter: taskStart, hasTaskStartPreference: true });
  },
  isSettingsOpen: false,
  theme: 'system',
  isDark: Appearance.getColorScheme() === 'dark',

  setIsSettingsOpen: (isOpen) => set({ isSettingsOpen: isOpen }),

  setTheme: async (theme) => {
    set({ theme, isDark: resolveIsDark(theme) });
    try {
      if (localProfileId) await savePreference(localProfileId, 'theme', theme);
      else await SecureStore.setItemAsync(THEME_KEY, theme);
    } catch {
      // Theme still applies in memory when secure persistence is unavailable.
    }
  },

  loadTheme: async () => {
    try {
      const saved = localProfileId
        ? ((await preferences(localProfileId)).theme ?? 'system')
        : ((await SecureStore.getItemAsync(THEME_KEY)) ?? 'system');
      if (saved && ['light', 'dark', 'system'].includes(saved)) {
        const t = saved as ThemeMode;
        set({ theme: t, isDark: resolveIsDark(t) });
      }
    } catch {
      // Keep the system default when secure persistence is unavailable.
    }
  },
}));
