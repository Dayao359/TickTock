import { useEffect, useRef } from 'react';
import { AppState, type ScrollView, type NativeSyntheticEvent, type NativeScrollEvent } from 'react-native';
import { usePathname, useRouter, type Href } from 'expo-router';
import { create } from 'zustand';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { type StartPage, type TaskStart, readTaskStart, startPages, useUIStore } from '@/state/ui/useUIStore';
import { getResumePoint, setResumePoint } from './storage';

type ViewState = {
  section: '倒计时' | '打卡';
  filter?: TaskStart;
  listId?: string;
};
export const useViewState = create<ViewState>(() => ({ section: '打卡' }));
type Point = ViewState & { userId: string; tab: StartPage; path: string; offsets: Record<string, number>; reason?: 'background' | 'update' };
let current: { tab: StartPage; path: string } = { tab: 'tasks', path: '/tasks' };
let offsets: Record<string, number> = {};
let restorePath: string | undefined;
export function cancelRestoredPath() {
  restorePath = undefined;
}
const safePage = /^\/(tasks|matrix|focus|countdown|stats|about|profile-edit|countdown-new|today\/new|(?:habit|task)\/[\w:-]+|list\/[\w:-]+(?:\/task\/[\w:-]+)?|filter\/(?:lists|today|trash)\/[\w:-]+)$/;
export function resetWorkspaceMemory() {
  current = { tab: 'tasks', path: '/tasks' };
  offsets = {};
  restorePath = undefined;
  useViewState.setState({ section: '打卡', filter: undefined, listId: undefined });
  useUIStore.setState({ pendingStartPage: null });
}
export async function saveWorkspace(reason: 'background' | 'update' = 'update') {
  const user = useAuthStore.getState().user;
  const userId = user?.id ?? user?.email;
  const pending = useUIStore.getState().pendingStartPage;
  const target = pending ? { tab: pending, path: '/' + pending } : current;
  if (userId) await setResumePoint(JSON.stringify({ userId, ...target, ...useViewState.getState(), offsets, reason }));
}
export async function resumeTab(userId: string, fallback: StartPage): Promise<StartPage> {
  try {
    const raw = await getResumePoint();
    if (!raw) return fallback;
    const point: Point = JSON.parse(raw);
    await setResumePoint(null);
    if (typeof point.path !== 'string') return fallback;
    if (point.path === '/trash') {
      point.tab = 'tasks';
      point.filter = 'trash';
      point.path = '/tasks';
    }
    point.path = point.path.replace(/^\/filter\/done\//, '/filter/today/');
    if (point.userId !== userId || !Object.hasOwn(startPages, point.tab) || !safePage.test(point.path)) return fallback;
    const prefs = useUIStore.getState();
    const normalStart = point.reason !== 'update';
    const tab = normalStart && prefs.hasStartPagePreference ? fallback : point.tab;
    const useDefaultFilter = normalStart && prefs.hasTaskStartPreference;
    const useDefaultPage = normalStart && prefs.hasStartPagePreference;
    offsets = point.offsets ?? {};
    useViewState.setState({ section: point.section === '倒计时' ? '倒计时' : '打卡',
      listId: !useDefaultFilter && typeof point.listId === 'string' ? point.listId : undefined,
      filter: useDefaultFilter ? prefs.taskStart : readTaskStart(point.filter) });
    restorePath = useDefaultPage || (useDefaultFilter && tab === 'tasks') || point.path === '/' + tab ? undefined : point.path;
    return tab;
  } catch { return fallback; }
}
export function useWorkspaceResume() {
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (!safePage.test(path)) return;
    const tab = path.slice(1);
    current = { tab: Object.hasOwn(startPages, tab) ? tab as StartPage : current.tab, path };
    if (restorePath && Object.hasOwn(startPages, tab)) {
      const next = restorePath;
      restorePath = undefined;
      router.push(next as Href);
    }
  }, [path, router]);
  useEffect(() => {
    const unsubscribe = useAuthStore.subscribe((state, previous) => {
      if (previous.user && previous.user.id !== state.user?.id) resetWorkspaceMemory();
    });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') void saveWorkspace('background').catch(() => undefined);
    });
    return () => { subscription.remove(); unsubscribe(); };
  }, []);
}
export function useScrollMemory(key: string) {
  const ref = useRef<ScrollView>(null);
  const pending = useRef({ key, y: offsets[key] ?? 0 });
  if (pending.current.key !== key) pending.current = { key, y: offsets[key] ?? 0 };
  return { ref, scrollEventThrottle: 32,
    onContentSizeChange: (_: number, height: number) => {
      if (pending.current.y > 0 && height > pending.current.y) {
        ref.current?.scrollTo({ y: pending.current.y, animated: false });
        pending.current.y = 0;
      }
    },
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!pending.current.y) offsets[key] = Math.max(0, event.nativeEvent.contentOffset.y);
    },
  };
}
