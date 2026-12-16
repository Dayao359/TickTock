import { prisma } from '../prisma';
import type { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { isCalendarDay, nextDueDate, shiftReminder, todayInZone } from './taskSchedule';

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

    if (!task.date || !isCalendarDay(task.date)) {
      continue;
    }

    const repeatAnchor = task.repeatAnchor ?? Number(task.date.slice(8));
    const nextDate = nextDueDate(task.date, task.repeat.toLowerCase() as Parameters<typeof nextDueDate>[1],
      todayInZone(task.scheduleZone), task.repeatDays, repeatAnchor);

    let subtasksData: string | null = null;
    if (task.subtasks) {
      try {
        subtasksData = JSON.stringify(JSON.parse(task.subtasks).map((st: any) => ({ ...st, completed: false })));
      } catch {
        subtasksData = task.subtasks;
      }
    }

    // A stable primary key also covers simultaneous completion/list requests.
    const id = 'repeat_' + createHash('sha256').update(task.id).digest('hex');
    await db.task.createMany({
      skipDuplicates: true,
      data: {
        id,
        title: task.title,
        content: task.content,
        date: nextDate,
        priority: task.priority,
        completed: false,
        deleted: false,
        pinned: task.pinned,
        repeat: task.repeat,
        repeatDays: task.repeatDays, repeatAnchor, scheduleZone: task.scheduleZone,
        reminder: shiftReminder(task.reminder, task.date, nextDate, task.scheduleZone),
        reminderFired: false,
        tags: task.tags,
        attachments: task.attachments,
        subtasks: subtasksData,
        sourceId: task.id,
        userId: task.userId,
        groupId: task.groupId,
      },
    });
  }
};
