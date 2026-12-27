import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { apiClient } from '@/shared/api/client';
import type { ApiResponse } from '@/shared/api/types';
import { fetchPagedData } from '@/shared/api/pagination';
import { habitsApi, type HabitCard } from '@/features/countdown/habits';
import { localProfileId, workspaceGeneration } from '@/features/local/context';
import { useTaskFocus } from '@/features/focus/taskFocus';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { onWorkspaceRefresh } from '@/state/workspace/live';
import { showToast } from '@/shared/components/ui/Toast';
import { t } from '@/shared/i18n';
import { insight, localDay, interval, type Session, type Period, type Range } from './analysis';

type RecordRow =
  | { kind: 'tasks'; id: string; value: { title: string } }
  | { kind: 'focus-sessions'; id: string; value: Session }
  | { kind: 'groups' | 'notifications' | 'habits' | 'countdown-events' };
async function allSessions() {
  // Old account servers ignore pagination and return only the latest 100.
  // The existing read-only snapshot uses portable task IDs. Resolve titles
  // within that snapshot and discard unrelated rows, without fetching images.
  const { data } = await apiClient.get<ApiResponse<{ records: RecordRow[] }>>(
    '/local-sync/backup',
    { silent: true, timeout: 90000 },
  );
  const names = new Map<string, string>();
  for (const r of data.records) if (r.kind === 'tasks') names.set(r.id, r.value.title);
  return data.records.flatMap((r) =>
    r.kind === 'focus-sessions' ? [{ ...r.value, taskName: names.get(r.value.taskId ?? '') }] : [],
  );
}
type History = { sessions: Session[]; cards: HabitCard[]; cutoff?: number };
export function useStatistics(period: Period, custom: Range) {
  const [data, setData] = useState<History>();
  const [failed, setFailed] = useState(false),
    [refreshing, setRefreshing] = useState(false),
    [busy, setBusy] = useState(false);
  const [today, setToday] = useState(localDay);
  const range = useMemo(() => interval(period, today, custom), [period, today, custom]);
  const { from } = range;
  const version = useRef(0),
    lock = useRef(false);
  const tasks = useWorkspaceStore((s) => s.tasks);
  const load = useCallback(async (pull = false) => {
    const token = ++version.current,
      epoch = workspaceGeneration;
    if (pull) setRefreshing(true);
    try {
      const store = useWorkspaceStore.getState();
      const [cards, sessions] = await Promise.all([
        habitsApi.list(true),
        fetchPagedData<Session>('/focus-sessions', 100, true),
        pull || !store.hydrated
          ? store.reloadData({ silent: true, notifications: false })
          : undefined,
      ]);
      if (token !== version.current || epoch !== workspaceGeneration) return;
      const cutoff =
        !localProfileId && sessions.length === 100
          ? localDay(new Date(sessions[99].startedAt))
          : undefined;
      setData({ cards: cards.data, sessions, cutoff });
      setToday(localDay());
      setFailed(false);
    } catch {
      if (token === version.current) setFailed(true);
    } finally {
      if (token === version.current) setRefreshing(false);
    }
  }, []);
  const [active, setActive] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setActive(true);
      void load();
      const stopFocus = useTaskFocus.subscribe((current, previous) => {
        if (current.revision !== previous.revision) void load();
      });
      const unbind = onWorkspaceRefresh(['habits', 'focus-sessions'], () => load());
      const foreground = AppState.addEventListener('change', (s) => {
        if (s === 'active') void load();
      });
      const timer = setInterval(() => {
        if (localDay() !== today) void load();
      }, 30000);
      return () => {
        version.current++;
        setActive(false);
        stopFocus();
        unbind();
        foreground.remove();
        clearInterval(timer);
      };
    }, [load, today]),
  );
  const needsHistory = data?.cutoff != null && from <= data.cutoff;
  useEffect(() => {
    if (!active || !needsHistory) return;
    let live = true;
    const epoch = workspaceGeneration;
    void allSessions()
      .then((sessions) => {
        if (live && epoch === workspaceGeneration)
          setData((prev) =>
            prev === data && prev ? { ...prev, sessions, cutoff: undefined } : prev,
          );
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [active, data, needsHistory]);
  const undo = async (card: HabitCard) => {
    if (!card.lastEntryId || lock.current) return;
    const epoch = workspaceGeneration;
    lock.current = true;
    setBusy(true);
    try {
      const response = await habitsApi.undo(card.id, card.lastEntryId);
      if (epoch !== workspaceGeneration) return;
      version.current++;
      setRefreshing(false);
      setData(
        (prev) =>
          prev && { ...prev, cards: prev.cards.map((c) => (c.id === card.id ? response.data : c)) },
      );
      showToast(t('已撤销最近一次打卡'), 'success');
    } catch {
      if (epoch === workspaceGeneration) {
        showToast(t('撤销失败，请刷新后重试'), 'error');
        void load();
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const habits = useMemo(() => data?.cards.map(insight) ?? [], [data?.cards]);
  return {
    today,
    range,
    tasks,
    habits,
    sessions: data?.sessions,
    failed,
    loading: !data || needsHistory,
    refreshing,
    busy,
    undo,
    refresh: () => load(true),
  };
}
