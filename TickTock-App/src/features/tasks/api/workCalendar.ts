import { isAxiosError } from 'axios';
import { File, Paths } from 'expo-file-system';
import { localProfileId, workspaceGeneration } from '@/features/local/context';
import { activeServer } from '@/shared/config/server';
import { apiClient } from '@/shared/api/client';
import { t as tr } from '@/shared/i18n';
import { installWorkCalendar, resetWorkCalendars, WORK_CALENDARS } from '@/shared/lib/workCalendar';
import type { Task } from '@/shared/types';

const cacheFile = () => new File(Paths.document, 'work-calendar.json');
let cached: Promise<void> | undefined;
let refreshing: Promise<void> | undefined;
let source: string | undefined;
let generation = -1;

function selectCalendar() {
  const api = localProfileId ? '' : activeServer().api;
  if (api !== source || generation !== workspaceGeneration) {
    source = api;
    generation = workspaceGeneration;
    cached = refreshing = undefined;
    supported = completionSupported = repeatUndoSupported = false;
    resetWorkCalendars();
  }
  return api;
}
let supported = false;
let completionSupported = false;
let repeatUndoSupported = false;

function install(data: unknown) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  let valid = false;
  for (const [key, calendar] of Object.entries(data)) {
    if (/^\d{4}$/.test(key) && installWorkCalendar(Number(key), calendar)) valid = true;
  }
  return valid;
}

// Local profiles use the bundled calendar. Never import overrides from another server.
export function loadCachedWorkCalendar() {
  const api = selectCalendar();
  if (!api) return Promise.resolve();
  const epoch = workspaceGeneration;
  return cached ??= (async () => {
    try {
      const file = cacheFile();
      if (!file.exists) return;
      const data = JSON.parse(await file.text());
      if (epoch === workspaceGeneration && data?.api === api) install(data.calendars);
    } catch {
      // An unreadable cache leaves the bundled calendar in effect.
    }
  })();
}

async function download() {
  const epoch = workspaceGeneration;
  const api = selectCalendar();
  supported = false;
  completionSupported = false;
  repeatUndoSupported = false;
  await loadCachedWorkCalendar();
  if (!api || epoch !== workspaceGeneration) return;
  const response = await apiClient.get<{ calendars?: unknown; completionRepeat?: boolean; repeatUndoPolicy?: boolean }>(
    '/work-calendar', { silent: true, timeout: 6000 },
  );
  if (epoch !== workspaceGeneration || source !== api) return;
  supported = install(response?.calendars);
  completionSupported = supported && response?.completionRepeat === true;
  repeatUndoSupported = response?.repeatUndoPolicy === true;
  if (!supported) return;
  try {
    // Only the normalized, version-checked entries are written, never the raw response.
    cacheFile().write(JSON.stringify({ api, calendars: WORK_CALENDARS }));
  } catch {
    // The newly installed calendar is still usable for this session.
  }
}

function requestCalendar() {
  selectCalendar();
  if (refreshing) return refreshing;
  const current = download().finally(() => {
    if (refreshing === current) refreshing = undefined;
  });
  return refreshing = current;
}

export async function refreshWorkCalendar() {
  await requestCalendar().catch(() => undefined);
}

export class RepeatPolicyError extends Error {}

export async function assertRepeatUndoSupported() {
  selectCalendar();
  if (localProfileId || repeatUndoSupported) return;
  await refreshWorkCalendar();
  if (!repeatUndoSupported) throw new RepeatPolicyError(tr('暂时无法确保保留下一期，未取消完成'));
}

type Schedule = Partial<Pick<Task, 'legalWorkday' | 'restPolicy' | 'repeatMonth' | 'date'>> & { repeat?: string };
const usesCompletion = (value: Schedule) => value.repeat === 'completion' || value.repeat === 'COMPLETION';
export function needsWorkCalendar(value: Schedule) {
  // A legacy server already derives the annual month from the due date.
  return usesCompletion(value) || value.legalWorkday === true || (value.restPolicy != null && value.restPolicy !== 'none') ||
    (value.repeatMonth != null && typeof value.date === 'string' && value.repeatMonth !== Number(value.date.slice(5, 7)));
}

// Validate the strongest capability in a mixed backup before uploading any record.
export async function assertSchedulesSupported(rows: { kind: string; value: Record<string, unknown> | null }[]) {
  let guarded: Schedule | undefined;
  for (const { kind, value } of rows) {
    if (kind !== 'tasks' || !value || !needsWorkCalendar(value)) continue;
    guarded = value;
    if (usesCompletion(value)) break;
  }
  if (guarded) await assertScheduleSupported(guarded);
}

// Older servers silently omit unknown fields. A cached calendar is not evidence of server support.
export async function assertScheduleSupported(value: Schedule) {
  selectCalendar();
  const completion = usesCompletion(value);
  if (localProfileId || !needsWorkCalendar(value) || (completion ? completionSupported : supported)) return;
  const epoch = workspaceGeneration;
  try {
    await requestCalendar();
  } catch (error) {
    if (!isAxiosError(error) || error.response?.status !== 404)
      throw Error(tr(completion ? '无法确认完成后重复支持情况，请联网后重试' : '无法确认调休规则支持情况，请联网后重试'));
  }
  if (epoch !== workspaceGeneration) throw Error(tr('工作区已切换'));
  if (completion && !completionSupported) throw Error(tr('账号服务暂不支持完成后重复，请先使用本地模式'));
  if (!supported) throw Error(tr('账号服务暂不支持调休规则，请先使用本地模式'));
}
