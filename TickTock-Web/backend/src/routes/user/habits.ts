import { Router } from 'express';
import { z } from 'zod';
import type { HabitCard } from '@prisma/client';
import { prisma } from '../../prisma';
import { validateBody } from '../../middleware/validateBody';
import { asyncHandler } from '../../utils/asyncHandler';
import { success, error } from '../../utils/response';
import { HttpError } from '../../utils/ownership';
import { calendarDay, habitProgress } from '../../services/habitProgress';

const router = Router();
const request = z.object({ requestId: z.string().min(8).max(80) });
const create = request.extend({
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  icon: z.enum(['book-outline', 'walk-outline', 'water-outline', 'moon-outline', 'leaf-outline', 'star-outline']),
  countMode: z.enum(['daily', 'total', 'weekly']),
  dayMode: z.enum(['streak', 'cumulative']),
  targetCount: z.number().int().min(1).max(9999),
  targetDays: z.number().int().min(0).max(9999),
  reward: z.string().trim().max(180),
  timeZone: z.string().max(80).refine((zone) => {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
  }),
});
const include = { entries: { select: { id: true, day: true }, orderBy: { id: 'desc' } } } as const;
const validTarget = (goal: { countMode: string; targetCount: number; targetDays: number }) =>
  goal.countMode === 'weekly' ? goal.targetCount <= 7 : goal.targetDays > 0;
type Stored = HabitCard & { entries: { id: string; day: string }[] };

function present(card: Stored, now = new Date()) {
  const today = calendarDay(now, card.timeZone);
  // A completed streak stays earned after its last day.
  const progress = habitProgress(card, card.entries, card.completedAt && card.countMode !== 'weekly' ? calendarDay(card.completedAt, card.timeZone) : today);
  return {
    lastEntryId: card.entries[0]?.id ?? null,
    id: card.id, name: card.name, color: card.color, icon: card.icon, reward: card.reward,
    targetCount: card.targetCount, targetDays: card.targetDays, countMode: card.countMode, dayMode: card.dayMode,
    completedAt: card.completedAt, claimedAt: card.claimedAt, timeZone: card.timeZone, today, ...progress,
    todayCount: progress.history.find((d) => d.day === today)?.count ?? 0,
  };
}
const missing = () => new HttpError(404, error('打卡卡片不存在', 'NOT_FOUND'));

router.get('/', asyncHandler(async (req, res) => {
  const cards = await prisma.habitCard.findMany({ where: { userId: req.user!.id }, include, orderBy: { createdAt: 'desc' } });
  res.json(success(cards.map((c) => present(c))));
}));

router.post('/', validateBody(create.refine(validTarget)), asyncHandler(async (req, res) => {
  const data = req.body as z.infer<typeof create>;
  const userId = req.user!.id;
  let card: Stored;
  try {
    card = await prisma.habitCard.create({ data: { userId, ...data }, include });
  } catch (e) {
    if (!(e && typeof e === 'object' && 'code' in e && e.code === 'P2002')) throw e;
    card = await prisma.habitCard.findUniqueOrThrow({
      where: { userId_requestId: { userId, requestId: data.requestId } }, include,
    });
  }
  res.json(success(present(card)));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const card = await prisma.habitCard.findFirst({ where: { id: String(req.params.id), userId: req.user!.id }, include });
  if (!card) throw missing();
  res.json(success(present(card)));
}));

const editGoal = create.omit({ requestId: true, timeZone: true });
router.patch('/:id', validateBody(editGoal.refine(validTarget)), asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  const userId = req.user!.id;
  const goal = req.body as z.infer<typeof editGoal>;
  const result = await prisma.$transaction(async (tx) => {
    const lock = await tx.habitCard.updateMany({ where: { id, userId }, data: { revision: { increment: 1 } } });
    if (!lock.count) throw missing();
    const previous = await tx.habitCard.findUniqueOrThrow({ where: { id }, include });
    const rulesChanged = previous.targetCount !== goal.targetCount || previous.targetDays !== goal.targetDays ||
      previous.countMode !== goal.countMode || previous.dayMode !== goal.dayMode;
    const now = new Date();
    let completedAt = previous.completedAt;
    if (goal.countMode === 'weekly' && goal.targetDays === 0) completedAt = null;
    else if (rulesChanged && !previous.claimedAt) {
      const eligible = habitProgress(goal, previous.entries, calendarDay(now, previous.timeZone)).eligible;
      completedAt = eligible ? previous.completedAt ?? now : null;
    }
    const updated = await tx.habitCard.update({ where: { id }, data: { ...goal, completedAt }, include });
    return present(updated, now);
  });
  res.json(success(result));
}));

router.post('/:id/check-ins', validateBody(request), asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  const userId = req.user!.id;
  const { requestId } = req.body as z.infer<typeof request>;
  const result = await prisma.$transaction(async (tx) => {
    // Serialize check-ins before testing the daily cap and awarding completion.
    const lock = await tx.habitCard.updateMany({ where: { id, userId }, data: { revision: { increment: 1 } } });
    if (!lock.count) throw missing();
    const card = await tx.habitCard.findUniqueOrThrow({ where: { id }, include });
    const now = new Date();
    const day = calendarDay(now, card.timeZone);
    const current = present(card, now);
    if (card.completedAt || (card.countMode === 'daily' && current.todayCount >= card.targetCount) ||
      (card.countMode === 'weekly' && current.todayCount >= 1)) return current;
    const repeat = await tx.habitEntry.findUnique({ where: { cardId_requestId: { cardId: id, requestId } } });
    if (repeat) return current;
    const entry = await tx.habitEntry.create({ data: { cardId: id, day, requestId } });
    card.entries.unshift(entry);
    if (habitProgress(card, card.entries, day).eligible) {
      await tx.habitCard.update({ where: { id }, data: { completedAt: now } });
      card.completedAt = now;
    }
    return present(card, now);
  });
  res.json(success(result));
}));

router.delete('/:id/check-ins/:entryId', asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  const entryId = String(req.params.entryId);
  const userId = req.user!.id;
  const result = await prisma.$transaction(async (tx) => {
    const lock = await tx.habitCard.updateMany({ where: { id, userId }, data: { revision: { increment: 1 } } });
    if (!lock.count) throw missing();
    const card = await tx.habitCard.findUniqueOrThrow({ where: { id }, include });
    if (!card.entries.some(entry => entry.id === entryId)) return present(card);
    if (card.entries[0].id !== entryId) throw new HttpError(409, error('打卡记录已更新，请重新选择', 'ENTRY_CHANGED'));
    await tx.habitEntry.delete({ where: { id: entryId } });
    card.entries.shift();
    const reference = card.completedAt ?? new Date();
    if (card.completedAt && !habitProgress(card, card.entries, calendarDay(reference, card.timeZone)).eligible) {
      await tx.habitCard.update({ where: { id }, data: { completedAt: null } });
      card.completedAt = null;
    }
    return present(card);
  });
  res.json(success(result));
}));

router.delete('/:id', asyncHandler(async (req, res) => {
  await prisma.habitCard.deleteMany({ where: { id: String(req.params.id), userId: req.user!.id } });
  res.json(success({}));
}));

router.post('/:id/claim', asyncHandler(async (req, res) => {
  const id = String(req.params.id);
  const userId = req.user!.id;
  await prisma.habitCard.updateMany({ where: { id, userId, completedAt: { not: null }, claimedAt: null }, data: { claimedAt: new Date() } });
  const card = await prisma.habitCard.findFirst({ where: { id, userId }, include });
  if (!card) throw missing();
  if (!card.claimedAt) throw new HttpError(409, error('达标后即可领取奖励', 'GOAL_INCOMPLETE'));
  res.json(success(present(card)));
}));

export default router;
