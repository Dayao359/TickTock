import express, { Router } from 'express';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../prisma';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/AppError';
import { updateTaskSchema } from '../../validators/task';
import { createGroupSchema } from '../../validators/group';
import { createCountdownSchema } from '../../validators/countdown';
import { createFocusSessionSchema } from '../../validators/focusSession';
import { validateBody } from '../../middleware/validateBody';
import { emitWorkspaceChange } from '../../realtime/socketServer';
import { accountBackupRouter } from './accountBackup';

const router = Router();
const kinds = ['groups', 'tasks', 'focus-sessions', 'countdown-events', 'habits', 'notifications'] as const;
type Kind = (typeof kinds)[number];
type Tx = Prisma.TransactionClient;
const uuid = z.string().uuid();
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const envelope = z.object({
  account: z.string(),accountId:z.string().min(1).max(191),
  profile: uuid,
  kind: z.enum(kinds),
  id: uuid,
  revision: uuid,
  previous: uuid.nullable(),
  value: z.record(z.string(), z.unknown()).nullable(),
  resolution: z.object({ choice: z.enum(['cloud', 'local']), digest: fingerprint }).optional(),
  missingGroup: z.discriminatedUnion('choice', [
    z.object({ choice: z.literal('ungroup') }),
    z.object({ choice: z.literal('restore'), group: createGroupSchema, revision: uuid }),
  ]).optional(),
});
type Item = z.infer<typeof envelope>;
const task = updateTaskSchema.safeExtend({
  title: z.string().min(1).max(200),
  repeatPristine: z.boolean().optional(),
  order: z.number().int().nonnegative().optional(),
  createdAt: z.string().datetime(),
  sourceId: uuid.nullable(),
  groupId: uuid.nullable(),
  deletedAt: z.string().datetime().nullable(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .or(z.literal('')),
  subtasks: z.array(z.object({ id: z.string(), title: z.string(), completed: z.boolean() })),
});
const habit = z.object({
  name: z.string().min(1).max(80),
  icon: z.enum(['book-outline', 'walk-outline', 'water-outline', 'moon-outline', 'leaf-outline', 'star-outline']),
  color: z.string().regex(/^#[\da-f]{6}$/i),
  countMode: z.enum(['total', 'daily', 'weekly']),
  dayMode: z.enum(['streak', 'cumulative']),
  reward: z.string().max(180),
  targetCount: z.number().int().min(1).max(9999),
  targetDays: z.number().int().min(0).max(9999),
  timeZone: z
    .string()
    .max(80)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v });
        return true;
      } catch {
        return false;
      }
    }),
  completedAt: z.string().datetime().nullable(),
  claimedAt: z.string().datetime().nullable(),
  entries: z.array(z.object({ id: z.string().min(1).max(80), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })),
}).refine(h => h.countMode === 'weekly' ? h.targetCount <= 7 : h.targetDays > 0);
const notification = z.object({
  message: z.string().max(191),
  time: z.string().datetime(),
  read: z.boolean(),
  type: z.enum(['info', 'success', 'warning']),
});
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
// The phone assigns this UUID before syncing. An online completion of the same source
// must reserve the very same cloud row, even if the child is uploaded separately later.
function completionChildUuid(profile: string, sourceId: string) {
  const h = hash(JSON.stringify([profile, 'completion', sourceId]));
  const variant = (8 | (parseInt(h[16], 16) & 3)).toString(16);
  return [h.slice(0, 8), h.slice(8, 12), '8' + h.slice(13, 16), variant + h.slice(17, 20), h.slice(20, 32)].join('-');
}
function rowDigest(kind: Kind, value: unknown) {
  // Older receipts predate these default columns. Unchanged records must still compare equal.
  if (kind === 'countdown-events' && value && typeof value === 'object') {
    const row = { ...value } as Record<string, unknown>;
    if (row.annual == null) delete row.annual;
    return hash(JSON.stringify(row));
  }
  if (kind === 'countdown-events' && value && typeof value === 'object') {
    const row = { ...value } as Record<string, unknown>;
    if (row.annual == null) delete row.annual;
    return hash(JSON.stringify(row));
  }
  if (kind === 'tasks' && value && typeof value === 'object') {
    const row = { ...value } as Record<string, unknown>;
    if (!row.repeatDays) delete row.repeatDays;
    if (!row.repeatAnchor) delete row.repeatAnchor;
    if (row.repeatMonth == null) delete row.repeatMonth;
    if (!row.legalWorkday) delete row.legalWorkday;
    if (row.restPolicy === 'none') delete row.restPolicy;
    if (row.completedAt == null) delete row.completedAt;
    if (row.repeatInterval === 7) delete row.repeatInterval;
    if (row.repeatUnit === 'day') delete row.repeatUnit;
    if (!row.repeatPristine) delete row.repeatPristine;
    delete row.repeatChildId;
    if (!row.scheduleZone) delete row.scheduleZone;
    return hash(JSON.stringify(row));
  }
  return hash(JSON.stringify(value));
}
export const cloudKey = (user: string, profile: string, kind: Kind, id: string) =>
  'local_' + hash(JSON.stringify([user, profile, kind, id]));
async function current(tx: Tx, kind: Kind, id: string, userId: string) {
  const where = { id, userId };
  switch (kind) {
    case 'tasks':
      return tx.task.findFirst({ where });
    case 'groups':
      return tx.taskGroup.findFirst({ where });
    case 'countdown-events':
      return tx.countdownEvent.findFirst({ where });
    case 'focus-sessions':
      return tx.focusSession.findFirst({ where });
    case 'notifications':
      return tx.appNotification.findFirst({ where });
    case 'habits':
      return tx.habitCard.findFirst({ where, include: { entries: { orderBy: { id: 'asc' } } } });
  }
}
async function resolveTaskGroup(tx: Tx, item: Pick<Item, 'profile' | 'missingGroup'>, userId: string, localGroupId: string | null) {
  if (!localGroupId || item.missingGroup?.choice === 'ungroup') return null;
  const id = cloudKey(userId, item.profile, 'groups', localGroupId);
  if (await tx.taskGroup.findFirst({ where: { id, userId } })) return id;
  const choice = item.missingGroup;
  if (choice?.choice !== 'restore') {
    throw new AppError(409, '账号中的原清单已删除，请选择如何保存任务', 'SYNC_GROUP_MISSING');
  }
  // Restore only a missing group. A concurrent change to a live group must be preserved.
  const group = await tx.taskGroup.create({ data: { ...choice.group, id, userId } });
  const receipt = { revision: choice.revision, digest: hash(JSON.stringify(group)) };
  await tx.localSyncReceipt.upsert({
    where: { id }, create: { id, userId, ...receipt }, update: receipt,
  });
  return id;
}
async function apply(tx: Tx, item: Pick<Item, 'id' | 'profile' | 'kind' | 'value' | 'missingGroup'>, id: string, userId: string, backupKey?: (kind: Kind, id: string) => string) {
  const where = { id, userId },
    v = item.value;
  const key = backupKey ?? ((k: Kind, s: string) => cloudKey(userId, item.profile, k, s));
  switch (item.kind) {
    case 'groups': {
      if (!v) return tx.taskGroup.deleteMany({ where });
      const d = createGroupSchema.parse(v);
      return tx.taskGroup.upsert({ where: { id }, create: { ...where, ...d }, update: d });
    }
    case 'focus-sessions': {
      if (!v) return tx.focusSession.deleteMany({ where });
      const f = createFocusSessionSchema.extend({ startedAt: z.string().datetime(), taskId: uuid.nullable() }).parse(v);
      const d = { ...f, taskId: f.taskId ? key('tasks', f.taskId) : null };
      return tx.focusSession.upsert({ where: { id }, create: { ...where, ...d }, update: d });
    }
    case 'countdown-events': {
      if (!v) return tx.countdownEvent.deleteMany({ where });
      const parsed = createCountdownSchema.parse(v);
      const d = { ...parsed, annual: parsed.annual ?? Prisma.DbNull };
      return tx.countdownEvent.upsert({ where: { id }, create: { ...where, ...d }, update: d });
    }
    case 'notifications': {
      if (!v) return tx.appNotification.deleteMany({ where });
      const n = notification.parse(v);
      const d = { ...n, type: ({ info: 'INFO', success: 'SUCCESS', warning: 'WARNING' } as const)[n.type] };
      return tx.appNotification.upsert({ where: { id }, create: { ...where, ...d }, update: d });
    }
    case 'tasks': {
      if (!v) return tx.task.deleteMany({ where });
      const t = task.parse(v),
        attachments = t.attachments ?? [];
      if (
        attachments.length &&
        (await tx.localImage.count({
          where: { userId, id: { in: [...new Set(attachments)].map((a) => a.slice(9)) } },
        })) !== new Set(attachments).size
      )
        throw new AppError(400, '附件尚未上传', 'IMAGE_MISSING');
      const {order,...fields}=t;
      const d = {
        ...fields,sortOrder:order??null,
        completedAt: t.completedAt ? new Date(t.completedAt) : t.completed === false ? null : t.completedAt,
        repeatPristine: !!(t.repeatPristine && t.sourceId && t.repeat === 'COMPLETION' && !t.completed && !t.deleted),
        ...(!backupKey && t.repeat === 'COMPLETION'
          ? { repeatChildId: key('tasks', completionChildUuid(item.profile, item.id)) } : {}),
        repeatDays: t.repeatDays ?? 0, repeatAnchor: t.repeatAnchor ?? null, scheduleZone: t.scheduleZone ?? null,
        date: t.date || null,
        reminder: t.reminder || null,
        groupId: backupKey ? (t.groupId ? key('groups', t.groupId) : null) : await resolveTaskGroup(tx, item, userId, t.groupId),
        sourceId: t.sourceId ? key('tasks', t.sourceId) : null,
        subtasks: JSON.stringify(t.subtasks),
        tags: JSON.stringify(t.tags ?? []),
        attachments: JSON.stringify(attachments),
      };
      // On updates, legacy clients omit these fields. Keep the stored scheduling preferences.
      return tx.task.upsert({
        where: { id },
        create: { ...where, repeatMonth: null, legalWorkday: false, restPolicy: 'none', ...d },
        update: d,
      });
    }
    case 'habits': {
      if (!v) return tx.habitCard.deleteMany({ where });
      const { entries, ...d } = habit.parse(v);
      await tx.habitCard.upsert({
        where: { id },
        create: { ...where, ...d, requestId: id },
        update: { ...d, revision: { increment: 1 } },
      });
      await tx.habitEntry.deleteMany({ where: { cardId: id } });
      // The normal habit API treats the greatest entry id as the latest check-in.
      if (entries.length)
        await tx.habitEntry.createMany({
          data: entries
            .slice()
            .reverse()
            .map((e, i) => ({ id: 'a_' + id + '_' + String(i).padStart(10, '0'), cardId: id, requestId: e.id, day: e.day })),
        });
      return;
    }
  }
}
router.use('/backup', accountBackupRouter(async (tx, userId, row, resolve) => {
  await apply(tx, { id: row.id, kind: row.kind, value: row.value, profile: userId }, resolve(row.kind, row.id), userId, resolve);
}));
router.post(
  '/record',
  express.json({ limit: '2mb' }),
  validateBody(envelope),
  asyncHandler(async (req, res) => {
    const item = req.body as Item,
      user = req.user!;
    if (user.id!==item.accountId||user.email.toLowerCase() !== item.account.toLowerCase())
      throw new AppError(409, '登录账号已变更，请重新确认', 'ACCOUNT_CHANGED');
    const id = cloudKey(user.id, item.profile, item.kind, item.id);
    let mutated = false;
    const result = await prisma.$transaction(
      async (tx) => {
        const receipt = await tx.localSyncReceipt.findUnique({ where: { id } });
        if (receipt?.revision === item.revision) return { status: 'saved' };
        const before = await current(tx, item.kind, id, user.id),
          digest = rowDigest(item.kind, before);
        const changed = receipt ? receipt.digest !== digest || item.previous !== receipt.revision : before !== null;
        if (changed && item.resolution?.digest !== digest) return { status: 'conflict', digest, cloud: before };
        const keepCloud = changed && item.resolution?.choice === 'cloud';
        if (!keepCloud) {
          await apply(tx, item, id, user.id);
          mutated = true;
        }
        // The phone retains its own copy after choosing the account version. A later local edit
        // still needs consent to replace that account version, even when the server hasn't changed.
        const next = keepCloud ? 'kept-cloud' : rowDigest(item.kind, await current(tx, item.kind, id, user.id));
        await tx.localSyncReceipt.upsert({
          where: { id },
          create: { id, userId: user.id, revision: item.revision, digest: next },
          update: { revision: item.revision, digest: next },
        });
        return { status: 'saved' };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    if (mutated) emitWorkspaceChange(user.id, 'all');
    res.json({ success: true, data: result });
  }),
);
const imageInput = z.object({
  account: z.string(),accountId:z.string().min(1).max(191),
  base64: z
    .string()
    .min(4)
    .max(12 * 1024 * 1024),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic']),
});
router.put(
  '/images/:id',
  express.json({ limit: '13mb' }),
  validateBody(imageInput),
  asyncHandler(async (req, res) => {
    const d = imageInput.parse(req.body),
      id = String(req.params.id),
      user = req.user!;
    if (user.id!==d.accountId||d.account.toLowerCase() !== user.email.toLowerCase() || hash(d.base64) !== id)
      throw new AppError(400, '账号或文件校验失败', 'INVALID_IMAGE');
    const bytes = Buffer.from(d.base64, 'base64');
    const recognized = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]))
      ? 'image/jpeg'
      : bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
        ? 'image/png'
        : /^GIF8[79]a/.test(bytes.toString('ascii', 0, 6))
          ? 'image/gif'
          : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
            ? 'image/webp'
            : bytes.toString('ascii', 4, 8) === 'ftyp' &&
                ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(bytes.toString('ascii', 8, 12))
              ? 'image/heic'
              : null;
    if (recognized !== d.mime || bytes.toString('base64') !== d.base64)
      throw new AppError(400, '图片编码错误', 'INVALID_IMAGE');
    await prisma.localImage.upsert({
      where: { userId_id: { userId: user.id, id } },
      create: { userId: user.id, id, mime: d.mime, bytes },
      update: {},
    });
    res.json({ success: true });
  }),
);
router.get(
  '/images/:id',
  asyncHandler(async (req, res) => {
    const p = await prisma.localImage.findUnique({
      where: { userId_id: { userId: req.user!.id, id: String(req.params.id) } },
    });
    if (!p) {
      res.sendStatus(404);
      return;
    }
    res.set('Cache-Control', 'private, no-store').type(p.mime).send(p.bytes);
  }),
);
router.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof z.ZodError) {
    res.status(400).json({ success: false, error: { code: 'INVALID_RECORD', message: '记录格式不符合要求' } });
    return;
  }
  next(err);
});
export default router;
