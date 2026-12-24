import express, { Router } from 'express';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../prisma';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/AppError';

const kinds = ['groups', 'tasks', 'focus-sessions', 'countdown-events', 'habits', 'notifications'] as const;
type Kind = typeof kinds[number];
type Tx = Prisma.TransactionClient;
type Resolve = (kind: Kind, id: string) => string;
const uuid = z.string().uuid();
const row = z.object({ kind: z.enum(kinds), id: uuid, revision: uuid, value: z.record(z.string(), z.unknown()) });
type Row = z.infer<typeof row>;
type SaveRow = (tx: Tx, userId: string, row: Row, resolve: Resolve) => Promise<void>;
const input = z.object({ accountId: z.string().min(1), requestId: uuid, stamp: z.string().length(64), records: z.array(row) });
const hash = (v: string) => createHash('sha256').update(v).digest('hex');
function portable(v: string) {
  const h = hash(v);
  return [h.slice(0, 8), h.slice(8, 12), '5' + h.slice(13, 16), '8' + h.slice(17, 20), h.slice(20, 32)].join('-');
}
function jsonList(value: string | null): unknown[] {
  const list: unknown = value ? JSON.parse(value) : [];
  if (!Array.isArray(list)) throw new AppError(422, '账号中的列表数据格式异常', 'BACKUP_INVALID_LIST');
  return list;
}

async function snapshot(tx: Tx, userId: string) {
  const where = { userId }, orderBy = { id: 'asc' } as const;
  const [groups, tasks, focus, countdowns, habits, notifications] = await Promise.all([
    tx.taskGroup.findMany({ where, orderBy }), tx.task.findMany({ where, orderBy }),
    tx.focusSession.findMany({ where, orderBy }), tx.countdownEvent.findMany({ where, orderBy }),
    tx.habitCard.findMany({ where, orderBy, include: { entries: { orderBy: { id: 'desc' } } } }),
    tx.appNotification.findMany({ where, orderBy }),
  ]);
  const prefix = 'bk_' + hash(userId).slice(0, 24) + '_';
  const real = new Map<string, string>();
  function id(kind: Kind, dbId: string) {
    const namespace = prefix + kind + '_';
    const suffix = dbId.slice(namespace.length);
    return dbId.startsWith(namespace) && uuid.safeParse(suffix).success ? suffix : portable(kind + '/' + dbId);
  }
  const taskIds = new Set(tasks.map(t => t.id)), groupIds = new Set(groups.map(g => g.id));
  const taskRef = (ref: string | null) => ref && taskIds.has(ref) ? id('tasks', ref) : null;
  const records: Row[] = [];
  function add(kind: Kind, dbId: string, value: Row['value']) {
    const key = id(kind, dbId);
    real.set(kind + '/' + key, dbId);
    records.push({ kind, id: key, value, revision: portable(JSON.stringify(value)) });
  }
  for (const g of groups) add('groups', g.id, { label: g.label, color: g.color });
  for (const t of tasks) add('tasks', t.id, {
    title: t.title, content: t.content ?? '', date: t.date ?? '', priority: t.priority,
    repeat: t.repeat, repeatDays: t.repeatDays, repeatAnchor: t.repeatAnchor, scheduleZone: t.scheduleZone,
    repeatMonth: t.repeatMonth, legalWorkday: t.legalWorkday, restPolicy: t.restPolicy,
    repeatUnit: t.repeatUnit, repeatInterval: t.repeatInterval, repeatPristine: t.repeatPristine,
    completedAt: t.completedAt?.toISOString() ?? null,
    groupId: t.groupId && groupIds.has(t.groupId) ? id('groups', t.groupId) : null,
    tags: jsonList(t.tags), subtasks: jsonList(t.subtasks), attachments: jsonList(t.attachments),
    reminder: t.reminder, completed: t.completed, deleted: t.deleted, pinned: t.pinned,
    reminderFired: t.reminderFired, sourceId: taskRef(t.sourceId), deletedAt: t.deletedAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(), order: t.sortOrder ?? undefined,
  });
  for (const f of focus) add('focus-sessions', f.id, { startedAt: f.startedAt.toISOString(), duration: f.duration, completed: f.completed, taskId: taskRef(f.taskId) });
  for (const c of countdowns) add('countdown-events', c.id, {
    title: c.title, color: c.color, targetDate: c.targetDate, ...(c.annual ? { annual: c.annual } : {}),
  });
  for (const h of habits) add('habits', h.id, {
    name: h.name, color: h.color, icon: h.icon, reward: h.reward, timeZone: h.timeZone,
    countMode: h.countMode, dayMode: h.dayMode, targetCount: h.targetCount, targetDays: h.targetDays,
    entries: h.entries.map(e => ({ id: e.requestId, day: e.day })),
    completedAt: h.completedAt?.toISOString() ?? null, claimedAt: h.claimedAt?.toISOString() ?? null,
  });
  for (const n of notifications) add('notifications', n.id, { message: n.message, type: n.type.toLowerCase(), time: n.time.toISOString(), read: n.read });
  const resolve: Resolve = (kind, key) => real.get(kind + '/' + key) ?? prefix + kind + '_' + key;
  return { records, stamp: hash(JSON.stringify(records)), resolve };
}

export function accountBackupRouter(saveRow: SaveRow) {
  const router = Router();
  router.get('/', asyncHandler(async (req, res) => {
    const accountId = req.user!.id;
    const data = await prisma.$transaction(async tx => {
      const { records, stamp } = await snapshot(tx, accountId);
      const user = await tx.user.findUniqueOrThrow({ where: { id: accountId }, select: { name: true, avatar: true } });
      const profile = { id: portable('account/' + accountId), name: user.name,
        avatar: user.avatar && /^(tt-image:[a-f0-9]{64}|tt-avatar:[0-5]:[0-5])$/.test(user.avatar) ? user.avatar : 'tt-avatar:0:0' };
      return { accountId, records, stamp, profile };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 60000 });
    res.set('Cache-Control', 'no-store').json({ success: true, data });
  }));
  router.post('/', express.json({ limit: '128mb' }), asyncHandler(async (req, res) => {
    const packet = input.parse(req.body), userId = req.user!.id;
    if (packet.accountId !== userId) throw new AppError(409, '登录账号已变化，请重新选择文件', 'ACCOUNT_CHANGED');
    const receiptId = 'backup_' + hash(userId + '/' + packet.requestId);
    const digest = hash(JSON.stringify(packet.records));
    await prisma.$transaction(async tx => {
      const receipt = await tx.localSyncReceipt.findUnique({ where: { id: receiptId } });
      if (receipt) {
        if (receipt.digest !== digest) throw new AppError(409, '导入请求已变更', 'BACKUP_CHANGED');
        return;
      }
      const current = await snapshot(tx, userId);
      if (packet.stamp !== current.stamp) throw new AppError(409, '账号数据刚刚发生变化，请重新导入', 'BACKUP_CHANGED');
      const keys = new Set(packet.records.map(r => r.kind + '/' + r.id));
      if (keys.size !== packet.records.length) throw new AppError(400, '备份含重复记录标识', 'DUPLICATE_RECORD');
      for (const r of current.records) keys.add(r.kind + '/' + r.id);
      function resolve(kind: Kind, id: string) {
        if (!keys.has(kind + '/' + id)) throw new AppError(400, '备份记录关联不完整', 'BACKUP_REFERENCE');
        return current.resolve(kind, id);
      }
      for (const kind of kinds) for (const r of packet.records) if (r.kind === kind) await saveRow(tx, userId, r, resolve);
      await tx.localSyncReceipt.create({ data: { id: receiptId, userId, revision: packet.requestId, digest } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 120000 });
    res.json({ success: true, data: { saved: packet.records.length } });
  }));
  return router;
}
