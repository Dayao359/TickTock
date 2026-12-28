import { t as tr } from '@/shared/i18n';
import { CryptoDigestAlgorithm, digestStringAsync, randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { completionPreview, dayBit, dayInZone, isCalendarDay, nextDueDate, shiftReminder, todayInZone } from '@/shared/lib/taskSchedule';
import type { RepeatRule } from '@/shared/types';
import { loadCachedWorkCalendar } from '@/features/tasks/api/workCalendar';
import { calendarDay, habitProgress, storedHabit } from './habitProgress';
import { kinds, taskSchema, type Kind, type LocalRecord } from './model';
import { records, put, write } from './database';

type Fields = Record<string, unknown>;
const now = () => new Date().toISOString();
async function stableCreationId(profile: string, kind: 'habits' | 'completion', requestId: string) {
  const hash = await digestStringAsync(
    CryptoDigestAlgorithm.SHA256,
    JSON.stringify([profile, kind, requestId]),
  );
  // A deterministic UUIDv8 lets even a deleted card recognize a replay of its creation request.
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    '8' + hash.slice(13, 16),
    (8 | (parseInt(hash[16], 16) & 3)).toString(16) + hash.slice(17, 20),
    hash.slice(20, 32),
  ].join('-');
}

// A completion-based occurrence reuses its ID after undo. Distinguish recreations
// even when the device clock has not ticked between two serialized writes.
let lastClock = 0, lastCreation = 0;
function occurrenceCreatedAt() {
  const clock = Date.now();
  lastCreation = clock < lastClock ? clock : Math.max(clock, lastCreation + 1);
  lastClock = clock;
  return new Date(lastCreation).toISOString();
}

type OccurrenceUndo = 'legacy' | 'keep' | { id: string; createdAt: string };
function occurrenceUndo(request: Fields): OccurrenceUndo {
  if (!('undoRepeat' in request) && !('keepNextOccurrence' in request)) return 'legacy';
  const proof = request.undoRepeat;
  if (request.keepNextOccurrence === true || !proof || typeof proof !== 'object' ||
      !('id' in proof) || typeof proof.id !== 'string' ||
      !('createdAt' in proof) || typeof proof.createdAt !== 'string') return 'keep';
  return { id: proof.id, createdAt: proof.createdAt };
}

async function undoOccurrence(db: SQLiteDatabase, profile: string, tasks: LocalRecord[], parent: LocalRecord, undo: OccurrenceUndo) {
  const children = tasks.filter(r => r.value?.sourceId === parent.id);
  if (undo === 'keep') return children.length ? 'preserved' : undefined;
  if (!parent.value?.completed || parent.value.deleted || parent.value.repeat === 'NONE' || !children.length)
    return undo === 'legacy' ? undefined : 'preserved';
  const child = children[0];
  if (undo !== 'legacy' && (undo.id !== child.id || undo.createdAt !== child.value?.createdAt)) return 'preserved';
  if (children.length !== 1 || child.value?.repeat !== parent.value.repeat ||
      !child.value?.repeatPristine || child.value.completed || child.value.deleted ||
      tasks.some(r => r.value?.sourceId === child.id) ||
      (await records(db, profile, 'focus-sessions')).some(r => r.value?.taskId === child.id) ||
      await db.getFirstAsync("SELECT 1 FROM timer WHERE profile=? AND json_extract(state,'$.taskId')=?", profile, child.id))
    return 'preserved';
  // Keep a syncable tombstone. Rechecking the parent reuses this occurrence's stable identity.
  await put(db, profile, 'tasks', child.id, null);
  return 'removed';
}
function presentHabit(id: string, raw: Fields) {
  const h = storedHabit(raw),
    today = calendarDay(new Date(), h.timeZone);
  const p = habitProgress(
    h,
    h.entries,
    h.completedAt && h.countMode !== 'weekly' ? calendarDay(new Date(h.completedAt), h.timeZone) : today,
  );
  return {
    id,
    ...h,
    ...p,
    today,
    todayCount: p.history.find((d) => d.day === today)?.count ?? 0,
    lastEntryId: h.entries[0]?.id ?? null,
  };
}
async function mutateHabit(
  db: SQLiteDatabase,
  profile: string,
  r: LocalRecord,
  verb: string,
  action: string | undefined,
  entryId: string | undefined,
  body: Fields,
) {
  const h = storedHabit(r.value!),
    today = calendarDay(new Date(), h.timeZone);
  if (action === 'claim') {
    if (!h.completedAt) throw Error(tr("达标后即可领取奖励"));
    h.claimedAt ??= now();
  } else if (action === 'check-ins' && verb === 'POST') {
    const key = String(body.requestId);
    const p = habitProgress(h, h.entries, today);
    if (
      !h.completedAt &&
      !h.entries.some((e) => e.id === key) &&
      !(h.countMode === 'daily' && p.todayCount >= h.targetCount) &&
      !(h.countMode === 'weekly' && p.todayCount >= 1)
    )
      h.entries.unshift({ id: key, day: today });
  } else if (action === 'check-ins' && verb === 'DELETE') {
    if (!h.entries.some((entry) => entry.id === entryId)) return presentHabit(r.id, h);
    if (h.entries[0]?.id !== entryId) throw Error(tr("请刷新后撤销最近一次打卡"));
    h.entries.shift();
    delete h.keepCompletionAfterGoalEdit;
  } else if (verb === 'PATCH') {
    // Account mode keeps an earned reward complete when the user subsequently edits its goal.
    const rules = ['countMode', 'dayMode', 'targetCount', 'targetDays'] as const;
    if (h.claimedAt && h.completedAt && rules.some((key) => key in body && body[key] !== h[key])) {
      h.keepCompletionAfterGoalEdit = true;
    }
    Object.assign(h, body);
  } else throw Error(tr("不支持此打卡操作"));
  const day = h.completedAt ? calendarDay(new Date(h.completedAt), h.timeZone) : today;
  if (habitProgress(h, h.entries, day).eligible) h.completedAt ??= now();
  else if (verb === 'DELETE' || !h.claimedAt || (h.countMode === 'weekly' && h.targetDays === 0)) h.completedAt = null;
  await put(db, profile, 'habits', r.id, h);
  return presentHabit(r.id, h);
}
function stats(tasks: LocalRecord[], focus: LocalRecord[]) {
  const active = tasks.filter((r) => r.value && !r.value.deleted),
    done = active.filter((r) => r.value?.completed);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
  const focusSecondsByDate = new Map<string, number>();
  let totalFocusSeconds = 0;
  for (const { value } of focus) {
    if (!value) continue;
    const duration = Number(value.duration ?? 0);
    if (!Number.isFinite(duration) || duration <= 0) continue;
    totalFocusSeconds += duration;
    if (typeof value.startedAt !== 'string') continue;
    const startedAt = new Date(value.startedAt);
    if (!Number.isFinite(startedAt.getTime()) || startedAt < firstDay) continue;
    const date = calendarDay(startedAt, zone);
    focusSecondsByDate.set(date, (focusSecondsByDate.get(date) ?? 0) + duration);
  }
  const dates = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(today);
    day.setDate(day.getDate() - 29 + i);
    return calendarDay(day, zone);
  });
  const dailyCompletion = dates.map((date) => ({
    date,
    count: done.filter((r) => r.value?.date === date).length,
  }));
  const monthlyData = dailyCompletion.map(({ count }) => count);
  return {
    totalTasks: active.length,
    completedTasks: done.length,
    completionRate: active.length ? (100 * done.length) / active.length : 0,
    totalFocusMinutes: Math.floor(totalFocusSeconds / 60),
    monthlyData,
    weeklyData: monthlyData.slice(-7),
    charts: {
      dailyCompletion,
      dailyFocus: dates.map((date) => ({
        date,
        seconds: focusSecondsByDate.get(date) ?? 0,
        minutes: Math.floor((focusSecondsByDate.get(date) ?? 0) / 60),
      })),
      priorityDistribution: ['HIGH', 'MEDIUM', 'LOW', 'NONE'].map((priority) => ({
        priority,
        count: active.filter((r) => r.value?.priority === priority).length,
      })),
    },
  };
}
export function localRequest(profile: string, verb: string, url: string, input?: unknown) {
  const path = new URL(url, 'https://local.invalid');
  const [name, id, action, entryId] = path.pathname.slice(1).split('/');
  const data: Fields = input && typeof input === 'object' ? { ...(input as Fields) } : {};
  const undo = name === 'tasks' ? occurrenceUndo(data) : 'legacy';
  if (name === 'tasks') {
    delete data.undoRepeat;
    delete data.keepNextOccurrence;
    delete data.repeatCreated;
    delete data.repeatUndo;
    delete data.repeatUnavailable;
    delete data.repeatPristine;
  }
  // Capture the tap before the serialized database queue, which may finish after midnight.
  const completedAt = name === 'tasks' && data.completed === true ? data.completedAt ?? now() : null;
  return write(async (db) => {
    if (name === 'stats')
      return {
        success: true,
        data: stats(
          await records(db, profile, 'tasks'),
          await records(db, profile, 'focus-sessions'),
        ),
      };
    if (!(kinds as readonly string[]).includes(name)) throw Error(tr("此操作需要账号模式"));
    const kind = name as Kind,
      rows = await records(db, profile, kind);
    if (kind === 'tasks' && verb === 'GET')
      for (const r of rows) {
        const v = r.value;
        if (
          v &&
          !v.deleted &&
          !v.completed &&
          !v.reminderFired &&
          typeof v.reminder === 'string' &&
          Date.parse(v.reminder) <= Date.now()
        ) {
          v.reminderFired = true;
          await put(db, profile, 'tasks', r.id, v);
          await put(db, profile, 'notifications', randomUUID(), {
            message: (tr("任务提醒 · ") + v.title).slice(0, 191),
            type: 'info',
            time: now(),
            read: false,
          });
        }
      }
    const live = rows.filter((r) => r.value);
    const row = live.find((r) => r.id === id);
    const result = async () => {
      if (verb === 'GET') {
        if (kind === 'focus-sessions' && id === 'summary') {
          const taskId = path.searchParams.get('taskId');
          if (!taskId) throw Error(tr("需要任务 ID"));
          const sessions = live.filter(r => r.value?.taskId === taskId);
          return {
            sessions: sessions.length,
            seconds: sessions.reduce((sum, r) => sum + Number(r.value?.duration ?? 0), 0),
          };
        }
        if (id) {
          if (!row) throw Error(tr("记录不存在"));
          return kind === 'habits' ? presentHabit(id, row.value!) : { ...row.value, id };
        }
        const groups = kind === 'tasks' ? await records(db, profile, 'groups') : [];
        const items = live.filter(
          (r) =>
            kind !== 'tasks' ||
            path.searchParams.get('includeDeleted') === 'true' ||
            !r.value?.deleted,
        );
        if (kind === 'tasks')
          items.sort(
            (a, b) =>
              Number(a.value?.order ?? Infinity) - Number(b.value?.order ?? Infinity) ||
              String(b.value?.createdAt).localeCompare(String(a.value?.createdAt)),
          );
        const list = items.map((r) =>
          kind === 'habits'
            ? presentHabit(r.id, r.value!)
            : {
                ...r.value,
                id: r.id,
                ...(kind === 'tasks'
                  ? { group: groups.find((g) => g.id === r.value?.groupId)?.value?.label ?? '' }
                  : {}),
              },
        );
        if (!path.searchParams.has('page')) return list;
        const size = Number(path.searchParams.get('pageSize') || 100),
          offset = (Number(path.searchParams.get('page') || 1) - 1) * size;
        return { data: list.slice(offset, offset + size), total: list.length };
      }
      if (!id && verb === 'POST') {
        const key =
          kind === 'habits' && typeof data.requestId === 'string' && data.requestId
            ? await stableCreationId(profile, 'habits', data.requestId)
            : randomUUID();
        if (kind === 'habits') {
          const existing = rows.find((entry) => entry.id === key);
          if (existing?.value) return presentHabit(key, existing.value);
          if (existing) throw Error(tr("这张习惯卡已删除"));
        }
        const value = await put(db, profile, kind, key, {
          createdAt: now(), ...data, ...(kind === 'tasks' && { completedAt, repeatPristine: false }),
        });
        return kind === 'habits' ? presentHabit(key, value!) : { ...value, id: key };
      }
      if (kind === 'tasks' && id === 'reorder' && Array.isArray(data.taskIds)) {
        const byId = new Map(live.map((r) => [r.id, r]));
        const ids = new Set<string>(data.taskIds);
        const remaining = live
          .filter((r) => !ids.has(r.id))
          .sort(
            (a, b) =>
              Number(a.value?.order ?? Infinity) - Number(b.value?.order ?? Infinity) ||
              String(b.value?.createdAt).localeCompare(String(a.value?.createdAt)),
          );
        for (const [order, key] of [...ids, ...remaining.map((r) => r.id)].entries()) {
          const r = byId.get(key);
          if (r && r.value?.order !== order)
            await put(db, profile, kind, key, { ...r.value, order, repeatPristine: false });
        }
        return {};
      }
      if (kind === 'notifications' && id === 'all' && verb === 'DELETE') {
        for (const r of live) await put(db, profile, kind, r.id, null);
        return {};
      }
      if (!row) throw Error(tr("该记录不存在"));
      if (kind === 'habits' && (action || verb === 'PATCH'))
        return mutateHabit(db, profile, row, verb, action, entryId, data);
      if (verb === 'DELETE') {
        if (kind === 'groups')
          for (const task of await records(db, profile, 'tasks'))
            if (task.value?.groupId === id)
              await put(db, profile, 'tasks', task.id, { ...task.value, groupId: null, repeatPristine: false });
        await put(db, profile, kind, id, null);
        return { id };
      }
      const next: Fields = { ...row.value, ...data };
      if (kind === 'notifications' && action === 'read') next.read = true;
      if (kind === 'tasks') {
        if ('deleted' in data) next.deletedAt = data.deleted ? (row.value?.deletedAt ?? now()) : null;
        next.completedAt = !next.completed ? null : row.value?.completed ? row.value.completedAt : completedAt;
        if (row.value?.repeatPristine && Object.keys(data).some(k =>
          k !== 'reminderFired' && JSON.stringify(next[k]) !== JSON.stringify(row.value?.[k])))
          next.repeatPristine = false;
      }
      const saved = await put(db, profile, kind, id, next);
      if (kind === 'tasks' && data.completed === false && !next.deleted &&
          (undo !== 'legacy' || row.value?.repeat === 'COMPLETION')) {
        const repeatUndo = await undoOccurrence(db, profile, live, row, undo);
        return { ...saved, id, ...(repeatUndo && { repeatUndo }) };
      }
      if (
        kind === 'tasks' &&
        data.completed === true &&
        !next.deleted &&
        (next.repeat === 'COMPLETION' ? !row.value?.completed : typeof next.date === 'string' && isCalendarDay(next.date)) &&
        next.repeat !== 'NONE'
      ) {
        const existing = live.find(r => r.value?.sourceId === id);
        if (existing) {
          // Rechecking after the user kept the next occurrence must not revive
          // permission to undo it with the previous completion's receipt.
          if (!row.value?.completed && existing.value?.repeatPristine) {
            await put(db, profile, kind, existing.id, { ...existing.value, repeatPristine: false });
          }
          return { ...saved, id };
        }
        const t = taskSchema.parse(next);
        if (t.legalWorkday || t.restPolicy !== 'none') await loadCachedWorkCalendar();
        const byCompletion = t.repeat === 'COMPLETION';
        const repeatAnchor = byCompletion ? null : t.repeatAnchor ?? Number(t.date.slice(8));
        // Persist nominal anchors, even if a holiday moves the actual due date into another week or month.
        const repeatMonth = t.repeat === 'YEARLY' ? t.repeatMonth ?? Number(t.date.slice(5, 7)) : null;
        const repeatDays = t.repeat === 'WEEKLY' && !t.repeatDays ? dayBit(t.date) : t.repeatDays;
        const baseDay = byCompletion ? dayInZone(t.completedAt!, t.scheduleZone) : todayInZone(t.scheduleZone);
        const date = byCompletion
          ? completionPreview(baseDay, t).actual
          : nextDueDate(t.date, t.repeat.toLowerCase() as RepeatRule, baseDay, repeatDays, repeatAnchor ?? undefined,
            { legalWorkday: t.legalWorkday, restPolicy: t.restPolicy, repeatMonth });
        if (!date) return { ...saved, id, ...(byCompletion && { repeatUnavailable: true }) };
        const reminder = shiftReminder(t.reminder, isCalendarDay(t.date) ? t.date : baseDay, date, t.scheduleZone);
        const childId = byCompletion ? await stableCreationId(profile, 'completion', id) : randomUUID();
        if (live.some(r => r.id === childId)) return { ...saved, id };
        const createdAt = occurrenceCreatedAt();
        await put(db, profile, kind, childId, {
          ...t,
          sourceId: id,
          date,
          repeatAnchor,
          repeatMonth,
          repeatDays,
          repeatPristine: true,
          createdAt,
          completed: false,
          completedAt: null,
          reminderFired: reminder != null && Date.parse(reminder) <= Date.now(),
          reminder,
          subtasks: t.subtasks.map((s) => ({ ...s, completed: false })),
        });
        return { ...saved, id, repeatCreated: { id: childId, createdAt } };
      }
      return { ...saved, id };
    };
    return { success: true, data: await result() };
  });
}
