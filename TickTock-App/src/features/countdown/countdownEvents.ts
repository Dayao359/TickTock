import { requireOptionalNativeModule } from 'expo';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { taskReminderOwner } from '@/features/local/context';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { t, useLanguage } from '@/shared/i18n';
import { showToast } from '@/shared/components/ui/Toast';
import type { CountdownEvent } from '@/shared/types';
import { countdownApi } from './api/countdownApi';
import { alarmRows, currentDay } from './annualDate';
import { annualSchema } from './annualSchema';
import { loadAnnualFallback, saveAnnualFallback } from '@/shared/lib/storage';

async function restoreRule(owner: string, event: CountdownEvent, version: number) {
  const value = owner.startsWith('account.') ? await loadAnnualFallback(owner, event.id).catch(() => null) : null;
  if (event.annual) {
    const rule = annualSchema.safeParse(event.annual);
    if (!rule.success) return { ...event, annual: null };
    // A migrated row can initially have annual=null. Once a cloud rule has arrived,
    // a later removal on another device must not revive the legacy device-only rule.
    if (value && revision === version && owner === currentOwner(useAuthStore.getState())) {
      await saveAnnualFallback(owner, event.id, null)
        .catch(() => showToast(t('年度日期未能保存到本机'), 'error'));
    }
    return event;
  }
  if (!value) return event;
  try {
    const data = JSON.parse(value);
    const rule = annualSchema.safeParse(data.annual);
    if (rule.success && data.targetDate === event.targetDate) return { ...event, annual: rule.data };
  } catch { /* Ignore invalid device-only metadata. */ }
  return event;
}

type Scope = { owner: string | null; events: CountdownEvent[] | null };
export const useCountdownEvents = create<Scope>(() => ({ owner: null, events: null }));
const native = Platform.OS === 'android' ? requireOptionalNativeModule<{
  syncCountdowns?: (owner: string, json: string, english: boolean) => Promise<void>;
}>('TickTockFocusAlarm') : null;

const currentOwner = (auth: ReturnType<typeof useAuthStore.getState>) =>
  auth.privacyAccepted && !auth.syncPending
    ? taskReminderOwner(auth.localId, auth.isAuthenticated ? auth.user?.id || auth.user?.email : null)
    : null;

let revision = 0;
let reading: Promise<void> | null = null;
let nativeQueue = Promise.resolve();

function syncAlarms() {
  if (!native?.syncCountdowns) return;
  const { owner, events } = useCountdownEvents.getState();
  // A missing list on cold start preserves already scheduled alarms for the same owner.
  const today = currentDay();
  const rows = events?.flatMap(event => alarmRows(event, today)) ?? (owner ? null : []);
  const english = useLanguage.getState().language === 'en';
  nativeQueue = nativeQueue.then(() => native.syncCountdowns!(owner ?? '', JSON.stringify(rows), english))
    .catch(() => showToast(t('系统闹钟同步失败，请检查闹钟和通知权限。'), 'error'));
  return nativeQueue;
}

function enterScope(owner: string | null) {
  if (useCountdownEvents.getState().owner === owner) return;
  revision++;
  reading = null;
  useCountdownEvents.setState({ owner, events: null });
  void syncAlarms();
}

export async function refreshCountdowns(silent = false) {
  const owner = currentOwner(useAuthStore.getState());
  enterScope(owner);
  if (!owner || (reading && !silent)) return reading;
  // An event may arrive after the in-flight read took its snapshot.
  const version = ++revision;
  const read = countdownApi.list(silent).then(async response => {
    if (revision !== version || owner !== currentOwner(useAuthStore.getState())) return;
    if (!Array.isArray(response.data)) throw Error('Invalid countdown list');
    const events = await Promise.all(response.data.map(event => restoreRule(owner, event, version)));
    if (revision !== version || owner !== currentOwner(useAuthStore.getState())) return;
    useCountdownEvents.setState({ events });
    await syncAlarms();
  });
  reading = read;
  try { await read; } finally { if (reading === read) reading = null; }
}

// Apply the acknowledged mutation immediately. An older list response must not re-arm a deleted alarm.
async function changeCountdown(id: string | undefined, data: Omit<CountdownEvent, 'id'> | null) {
  const owner = currentOwner(useAuthStore.getState());
  enterScope(owner);
  if (!owner) throw Error('Workspace unavailable');
  if (!useCountdownEvents.getState().events) await refreshCountdowns();
  if (owner !== currentOwner(useAuthStore.getState())) throw Error('Workspace changed');
  let saved = data
    ? (await (id ? countdownApi.update(id, data) : countdownApi.create(data))).data
    : null;
  if (!data && id) await countdownApi.delete(id);
  const key = saved?.id ?? id;
  if (owner.startsWith('account.') && key) {
    const fallback = saved && data?.annual && !Object.hasOwn(saved, 'annual')
      ? { annual: data.annual, targetDate: saved.targetDate } : null;
    if (saved && fallback) saved = { ...saved, annual: fallback.annual };
    await saveAnnualFallback(owner, key, fallback ? JSON.stringify(fallback) : null)
      .catch(() => showToast(t('年度日期未能保存到本机'), 'error'));
  }
  if (owner !== currentOwner(useAuthStore.getState()) || useCountdownEvents.getState().owner !== owner) return;
  revision++;
  reading = null;
  const events = (useCountdownEvents.getState().events ?? []).filter(row => row.id !== (saved?.id ?? id));
  if (saved) events.push(saved);
  useCountdownEvents.setState({ events });
  await syncAlarms();
}

export const saveCountdown = (id: string | undefined, data: Omit<CountdownEvent, 'id'>) => changeCountdown(id, data);
export const deleteCountdown = (id: string) => changeCountdown(id, null);

export function useCountdownAlarmLifecycle() {
  const owner = useAuthStore(currentOwner);
  const loading = useAuthStore(s => s.loading);
  const language = useLanguage(s => s.language);
  useEffect(() => {
    if (Platform.OS !== 'android' || loading) return;
    enterScope(owner);
    void syncAlarms();
    if (!owner) return;
    const refresh = () => { void refreshCountdowns().catch(() => undefined); };
    refresh();
    if (!useAuthStore.getState().localId) return; // Remote foreground catch-up is coalesced by useSocket.
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => subscription.remove();
  }, [owner, loading, language]);
}
