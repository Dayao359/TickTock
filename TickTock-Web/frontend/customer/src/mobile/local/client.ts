import { calcNextDate, isCalendarDay, shiftReminder, todayInZone } from './repeat';
import { tr } from '../language';
import type { WorkspaceClient } from '../workspace';
import { useToastStore } from '../../contexts/ToastContext';
import { calendarDay, habitProgress, storedHabit } from './habitProgress';
import { kinds, schemas, taskSchema, type Backup, type Kind } from './model';
import { changeArchive, readArchive, saveRecord } from './storage';

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
function activeRows(a: Backup, kind: Kind) {
  return a.records.filter((r) => r.kind === kind && r.value);
}
function presentHabit(id: string, raw: Record<string, unknown>) {
  const h = storedHabit(raw),
    today = calendarDay(new Date(), h.timeZone);
  const p = habitProgress(h, h.entries, h.completedAt && h.countMode !== 'weekly' ? calendarDay(new Date(h.completedAt), h.timeZone) : today);
  return {
    id,
    ...h,
    ...p,
    today,
    todayCount: p.history.find((d) => d.day === today)?.count ?? 0,
    lastEntryId: h.entries[0]?.id ?? null,
  };
}
function stats(a: Backup, dayCount: number) {
  const all = activeRows(a, 'tasks').map((r) => r.value),
    active = all.filter((t) => !t.deleted);
  const sessions = activeRows(a, 'focus-sessions').map((r) => r.value);
  const now = new Date(),
    today = calendarDay(now, zone());
  const completed = active.filter((t) => t.completed),
    due = active.filter((t) => t.date === today);
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - now.getDay());
  weekStart.setHours(0, 0, 0, 0);
  const week = sessions.filter((s) => new Date(String(s.startedAt)) >= weekStart);
  const minutes = (rows: typeof sessions) => Math.round(rows.reduce((n, s) => n + Number(s.duration), 0) / 60);
  const days = Array.from({ length: dayCount }, (_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - dayCount + 1 + i);
    return calendarDay(d, zone());
  });
  const weeklyCompletion = Array.from({ length: 4 }, (_, i) => {
    const begin = new Date(weekStart);
    begin.setDate(begin.getDate() - 7 * (3 - i));
    const end = new Date(begin);
    end.setDate(end.getDate() + 6);
    const from = calendarDay(begin, zone()),
      to = calendarDay(end, zone());
    return {
      week: from.slice(5) + '–' + to.slice(5),
      count: completed.filter((t) => String(t.date) >= from && String(t.date) <= to).length,
    };
  });
  return {
    tasks: {
      total: active.length,
      completed: completed.length,
      deleted: all.length - active.length,
      completionRate: active.length ? Math.round((100 * completed.length) / active.length) : 0,
      today: { total: due.length, completed: due.filter((t) => t.completed).length },
    },
    focus: {
      totalMinutes: minutes(sessions),
      totalSessions: sessions.length,
      weekMinutes: minutes(week),
      weekSessions: week.length,
    },
    charts: {
      weeklyCompletion,
      dailyCompletion: days.map((date) => ({ date, count: completed.filter((t) => t.date === date).length })),
      dailyFocus: days.map((date) => ({
        date,
        minutes: minutes(sessions.filter((s) => calendarDay(new Date(String(s.startedAt)), zone()) === date)),
      })),
      priorityDistribution: ['HIGH', 'MEDIUM', 'LOW', 'NONE'].map((priority) => ({
        priority,
        count: active.filter((t) => t.priority === priority).length,
      })),
    },
  };
}
export function localClient(profile: string): WorkspaceClient {
  async function request(method: string, path: string, body: Record<string, unknown> = {}) {
    try {
      const [name, id, action, entry] = path.split('?')[0].split('/').slice(1);
      if (name === 'stats' && method === 'get') return { success: true, data: stats(await readArchive(profile), new URLSearchParams(path.split('?')[1]).get('days') === '30' ? 30 : 7) };
      if (method === 'get' && name === 'focus-sessions' && id === 'summary') {
        const taskId = new URLSearchParams(path.split('?')[1]).get('taskId');
        const sessions = activeRows(await readArchive(profile), 'focus-sessions').filter(r => r.value.taskId === taskId);
        const seconds = sessions.reduce((sum, r) => sum + Number(r.value.duration), 0);
        return { success: true, data: { seconds, sessions: sessions.length } };
      }
      const kind = kinds.find((k) => k === name);
      if (!kind) throw Error('当前功能需要同步账号');
      if (method === 'get') {
        const a = await readArchive(profile);
        const rows = activeRows(a, kind).map((r) =>
          kind === 'habits' ? presentHabit(r.id, r.value) : { ...r.value, id: r.id },
        );
        return { success: true, data: id ? rows.find((r) => r.id === id) : rows };
      }
      let creationId: string | undefined;
      if (kind === 'habits' && !id && method === 'post' && typeof body.requestId === 'string') {
        const digest = await crypto.subtle.digest(
          'SHA-256',
          new TextEncoder().encode(JSON.stringify([profile, 'habits', body.requestId])),
        );
        const hex = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
        creationId = [
          hex.slice(0, 8),
          hex.slice(8, 12),
          '8' + hex.slice(13, 16),
          (8 | (parseInt(hex[16], 16) & 3)).toString(16) + hex.slice(17, 20),
          hex.slice(20, 32),
        ].join('-');
      }
      const data = await changeArchive(profile, (a) => {
        if (kind === 'notifications' && id === 'all' && method === 'delete') {
          for (const r of activeRows(a, kind)) saveRecord(a, kind, r.id, null);
          return null;
        }
        const row = a.records.find((r) => r.kind === kind && r.id === id);
        if (id && !row?.value) throw Error('这条记录已被删除');
        const key = id || creationId || crypto.randomUUID();
        if (creationId) {
          const existing = a.records.find((r) => r.kind === kind && r.id === key);
          if (existing?.value) return presentHabit(key, existing.value);
          if (existing) throw Error('这张习惯卡已删除');
        }
        if (method === 'delete' && !action) {
          if (kind === 'groups')
            for (const t of activeRows(a, 'tasks')) {
              if (t.value.groupId === id) saveRecord(a, 'tasks', t.id, { ...t.value, groupId: null });
            }
          saveRecord(a, kind, key, null);
          return null;
        }
        const now = new Date().toISOString();
        let value: Record<string, unknown> = { ...row?.value, ...body };
        if (kind === 'tasks' && !id) value = { createdAt: now, ...value };
        if (kind === 'notifications')
          value = { time: now, read: false, type: 'info', ...value, ...(action === 'read' ? { read: true } : {}) };
        if (kind === 'habits' && id) {
          const h = storedHabit(row.value),
            today = calendarDay(new Date(), h.timeZone);
          if (action === 'claim') {
            if (!h.completedAt) throw Error('达标后即可领取奖励');
            h.claimedAt ??= now;
          } else if (action === 'check-ins' && method === 'post') {
            const key = String(body.requestId);
            const p = habitProgress(h, h.entries, today);
            if (
              !h.completedAt &&
              !h.entries.some((e) => e.id === key) &&
              !(h.countMode === 'daily' && p.todayCount >= h.targetCount) &&
              !(h.countMode === 'weekly' && p.todayCount >= 1)
            )
              h.entries.unshift({ id: key, day: today });
          } else if (action === 'check-ins' && method === 'delete') {
            if (!h.entries.some((item) => item.id === entry)) return presentHabit(id, h);
            if (h.entries[0]?.id !== entry) throw Error('请刷新后撤销最近一次打卡');
            h.entries.shift();
            delete h.keepCompletionAfterGoalEdit;
          } else if (method === 'patch') {
            // Account mode keeps an earned reward complete when the user subsequently edits its goal.
            const rules = ['countMode', 'dayMode', 'targetCount', 'targetDays'] as const;
            if (h.claimedAt && h.completedAt && rules.some((key) => key in body && body[key] !== h[key])) {
              h.keepCompletionAfterGoalEdit = true;
            }
            Object.assign(h, body);
          } else throw Error('不支持此打卡操作');
          const day = h.completedAt ? calendarDay(new Date(h.completedAt), h.timeZone) : today;
          if (habitProgress(h, h.entries, day).eligible) h.completedAt ??= now;
          else if (method === 'delete' || !h.claimedAt || (h.countMode === 'weekly' && h.targetDays === 0)) h.completedAt = null;
          value = h;
        }
        if (kind === 'tasks' && 'deleted' in body)
          value.deletedAt = value.deleted ? row?.value?.deletedAt || now : null;
        const checked = schemas[kind].parse(value);
        if (
          kind === 'tasks' &&
          body.completed === true &&
          !value.deleted &&
          typeof value.date === 'string' && isCalendarDay(value.date) &&
          value.repeat !== 'NONE' &&
          !activeRows(a, kind).some((r) => r.value.sourceId === id)
        ) {
          const t = taskSchema.parse(value);
          const repeatAnchor = t.repeatAnchor ?? Number(t.date.slice(8));
          const date = calcNextDate(t.date, t.repeat.toLowerCase() as Parameters<typeof calcNextDate>[1], todayInZone(t.scheduleZone), t.repeatDays, repeatAnchor);
          saveRecord(a, kind, crypto.randomUUID(), {
            ...t,
            sourceId: id,
            date,
            repeatAnchor,
            createdAt: now,
            completed: false,
            reminderFired: false,
            reminder: shiftReminder(t.reminder, t.date, date, t.scheduleZone),
            subtasks: t.subtasks.map((st) => ({ ...st, completed: false })),
          });
        }
        if (kind === 'tasks' && !id && Array.isArray(body.localPictures)) {
          for (const picture of body.localPictures as Backup['images']) {
            if (!a.images.some(image => image.id === picture.id)) a.images.push(picture);
          }
        }
        saveRecord(a, kind, key, checked);
        return kind === 'habits' ? presentHabit(key, checked) : { ...checked, id: key };
      });
      return { success: true, data };
    } catch (err) {
      useToastStore.getState().showToast(tr(err instanceof Error ? err.message : '本地读写失败'), 'error');
      throw err;
    }
  }
  return {
    get: (path) => request('get', path),
    post: (p, b) => request('post', p, b),
    patch: (p, b) => request('patch', p, b),
    put: (p, b) => request('put', p, b),
    delete: (p) => request('delete', p),
  };
}
