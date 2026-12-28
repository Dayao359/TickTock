import { prisma } from '../prisma';
import type { Prisma, Task } from '@prisma/client';
import { createHash } from 'node:crypto';
import { completionPreview, dayBit, dayInZone, isCalendarDay, nextDueDate, shiftReminder, todayInZone } from './taskSchedule';
import { repeatUnitSchema, restPolicySchema, type RepeatReceipt } from '../validators/task';

// A listing and a completion can both read the same source before taking a write
// lock. Retry only a transaction that Prisma reports as rolled back.
export async function repeatTransaction<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(run, { isolationLevel: 'Serializable' });
    } catch (error) {
      if (attempt >= 2 || !(error instanceof Error) || !('code' in error) || error.code !== 'P2034') throw error;
    }
  }
}

export async function undoRepeatOccurrence(
  db: Prisma.TransactionClient, source: Pick<Task, 'id' | 'userId' | 'repeat'>, receipt?: RepeatReceipt,
) {
  const { id: sourceId, userId } = source;
  const children = await db.task.findMany({ where: { userId, sourceId }, take: 2 });
  const child = children[0];
  if (!child) return receipt ? 'preserved' : undefined;
  if (children.length !== 1 || child.sourceId !== sourceId || child.userId !== userId || child.repeat !== source.repeat) {
    return 'preserved';
  }
  // The id is stable across re-completion. Require the original timestamp since
  // parsing can round a different value to the same millisecond.
  if (receipt && (child.id !== receipt.id || child.createdAt.toISOString() !== receipt.createdAt)) {
    return 'preserved';
  }
  // A completed, changed or independently used occurrence belongs to the user.
  if (!child.repeatPristine || child.completed || child.deleted ||
      await db.focusSession.findFirst({ where: { userId, taskId: child.id }, select: { id: true } }) ||
      await db.task.findFirst({ where: { userId, sourceId: child.id }, select: { id: true } })) {
    return 'preserved';
  }
  const { count } = await db.task.deleteMany({
    where: {
      id: child.id, userId, sourceId, repeatPristine: true, completed: false, deleted: false,
      createdAt: child.createdAt, updatedAt: child.updatedAt,
    },
  });
  return count ? 'removed' : 'preserved';
}

export const generateRepeatTasks = async (userId: string, taskId?: string, db: Prisma.TransactionClient = prisma) => {
  const repeatingTasks = await db.task.findMany({
    where: {
      userId,
      id: taskId,
      completed: true,
      deleted: false,
      repeat: {
        not: 'NONE',
      },
    },
  });

  if (!repeatingTasks.length) return;

  // 一次性查出所有已存在的下一期任务，避免 N+1 查询
  const existingNextTasks = await db.task.findMany({
    where: {
      sourceId: { in: repeatingTasks.map((t) => t.id) },
      userId,
    },
    select: { sourceId: true },
  });
  const existingSourceIds = new Set(existingNextTasks.map((t) => t.sourceId));

  for (const task of repeatingTasks) {
    if (existingSourceIds.has(task.id)) {
      continue;
    }

    const onCompletion = task.repeat === 'COMPLETION';
    // Offline uploads arrive a row at a time. Never race the phone to create its next
    // occurrence while listing the account between a parent and its child upload.
    if (onCompletion && !taskId && task.repeatChildId) continue;
    const completedDay = onCompletion && task.completedAt
      ? dayInZone(task.completedAt instanceof Date ? task.completedAt.toISOString() : task.completedAt, task.scheduleZone)
      : '';
    const date = task.date && isCalendarDay(task.date) ? task.date : completedDay;
    if (!date || (onCompletion && !completedDay)) continue;

    // Keep the nominal date even when a holiday moves this occurrence across a week or year.
    const repeatDays = task.repeat === 'WEEKLY' ? task.repeatDays || dayBit(date) : task.repeatDays;
    const repeatAnchor = task.repeatAnchor ?? Number(date.slice(8));
    const calendar = {
      repeatMonth: task.repeat === 'YEARLY' ? task.repeatMonth ?? Number(date.slice(5, 7)) : null,
      legalWorkday: task.legalWorkday ?? false,
      restPolicy: restPolicySchema.safeParse(task.restPolicy).data ?? 'none',
      repeatUnit: repeatUnitSchema.safeParse(task.repeatUnit).data ?? 'day',
      repeatInterval: task.repeatInterval ?? 7,
    };
    const nextDate = onCompletion
      ? completionPreview(completedDay, calendar).actual
      : nextDueDate(date, task.repeat.toLowerCase() as Parameters<typeof nextDueDate>[1],
          todayInZone(task.scheduleZone), repeatDays, repeatAnchor, calendar);
    if (!nextDate) {
      if (onCompletion && taskId) return { repeatUnavailable: true };
      continue;
    }
    if (!taskId && db === prisma) {
      // During list-based recovery an undo can commit between the two bulk reads.
      // Recheck this one source and its child together before recreating anything.
      await repeatTransaction(async tx => {
        await generateRepeatTasks(userId, task.id, tx);
      });
      continue;
    }
    const reminder = shiftReminder(task.reminder, date, nextDate, task.scheduleZone);

    let subtasksData: string | null = null;
    if (task.subtasks) {
      try {
        subtasksData = JSON.stringify(JSON.parse(task.subtasks).map((st: any) => ({ ...st, completed: false })));
      } catch {
        subtasksData = task.subtasks;
      }
    }

    // A stable primary key also covers simultaneous completion/list requests.
    const id = (onCompletion && task.repeatChildId) || 'repeat_' + createHash('sha256').update(task.id).digest('hex');
    const inserted = await db.task.createMany({
      skipDuplicates: true,
      data: {
        id,
        createdAt: new Date(Math.max(Date.now(), task.updatedAt?.getTime() ?? 0)),
        title: task.title,
        content: task.content,
        date: nextDate,
        priority: task.priority,
        completed: false,
        completedAt: null,
        repeatPristine: true,
        deleted: false,
        pinned: task.pinned,
        repeat: task.repeat,
        repeatDays, repeatAnchor: onCompletion ? null : repeatAnchor, scheduleZone: task.scheduleZone, ...calendar,
        reminder,
        // Keep the offset for the following occurrence without sending a stale reminder now.
        reminderFired: reminder !== null && Date.parse(reminder) <= Date.now(),
        tags: task.tags,
        attachments: task.attachments,
        subtasks: subtasksData,
        sourceId: task.id,
        userId: task.userId,
        groupId: task.groupId,
      },
    });
    // A duplicate skipped by the database was created by another operation.
    if (taskId && inserted.count === 1) {
      const child = await db.task.findFirst({
        where: { id, userId, sourceId: task.id }, select: { id: true, createdAt: true },
      });
      if (child) return { repeatCreated: { id: child.id, createdAt: child.createdAt.toISOString() } };
    }
  }
};
