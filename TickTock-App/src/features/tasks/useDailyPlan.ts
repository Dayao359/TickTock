import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { workspaceGeneration } from '@/features/local/context';
import { showToast } from '@/shared/components/ui/Toast';
import { t } from '@/shared/i18n';
import { getTodayStr } from '@/shared/lib/taskUtils';
import { readOrder } from './dailyPlan';

export interface DailyPlan {
  ids: string[];
  save: (ids: string[]) => boolean;
}
export const PlanContext = createContext<DailyPlan | null>(null);

export function taskStorage() {
  if (Platform.OS === 'web') return window.localStorage;
  // Match accountTimer's lazy native load. Web uses the browser store without loading SQLite.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const kv = (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).default;
  return { getItem: (key: string) => kv.getItem(key), setItem: (key: string, value: string) => kv.setItemSync(key, value) };
}

// Only the order is device-local. No task fields, reminders or sync records are written.
export function useDailyPlan(owner: string | null, today: string): DailyPlan | null {
  const key = owner && 'tasks.dailyPlan.' + owner;
  const generation = workspaceGeneration;
  const [loaded, setLoaded] = useState<{
    key: string; generation: number; day: string; ids: string[]; store: ReturnType<typeof taskStorage>;
  }>();
  const current = useRef(loaded);
  useEffect(() => {
    let active = true;
    current.current = undefined;
    if (!key) return;
    async function load(name: string) {
      try {
        const store = taskStorage();
        const ids = readOrder(await store.getItem(name), today);
        if (active && generation === workspaceGeneration) {
          current.current = { key: name, generation, day: today, ids, store };
          setLoaded(current.current);
        }
      } catch {
        if (active) showToast(t('无法读取今日计划'), 'error');
      }
    }
    void load(key);
    return () => { active = false; current.current = undefined; };
  }, [generation, key, today]);

  const save = useCallback((ids: string[]) => {
    if (!loaded || !key || generation !== workspaceGeneration || today !== getTodayStr() || current.current !== loaded) return false;
    try {
      loaded.store.setItem(key, JSON.stringify({ day: today, ids }));
      current.current = { ...loaded, ids };
      setLoaded(current.current);
      return true;
    } catch {
      showToast(t('无法保存今日计划'), 'error');
      return false;
    }
  }, [generation, key, loaded, today]);

  return loaded && loaded.key === key && loaded.day === today && loaded.generation === generation
    ? { ids: loaded.ids, save } : null;
}
