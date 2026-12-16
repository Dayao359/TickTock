import cron from 'node-cron';
import { prisma } from '../prisma';
import { sendMail } from '../services/mailService';

const TASK_REMINDER_CRON = process.env.TASK_REMINDER_CRON || '*/1 * * * *';

function stripHtml(content?: string | null) {
  if (!content) return '';
  return content.replace(/<[^>]*>/g, '').trim();
}

export function startTaskReminderEmailCron() {
  cron.schedule(TASK_REMINDER_CRON, async () => {
    try {
      const now = new Date();
      const candidates = await prisma.task.findMany({
        where: {
          reminder: { not: null },
          reminderFired: false,
          deleted: false,
          completed: false,
          user: { status: 'ACTIVE' },
        },
        select: {
          id: true,
          title: true,
          content: true,
          reminder: true,
          userId: true,
          user: { select: { email: true, name: true } },
        },
        take: 500,
      });

      for (const task of candidates) {
        if (!task.reminder) continue;
        const reminderAt = new Date(task.reminder);
        if (Number.isNaN(reminderAt.getTime()) || reminderAt > now) continue;

        try {
          const plainContent = stripHtml(task.content);
          await sendMail({
            to: task.user.email,
            subject: `TickTock 任务提醒：${task.title}`,
            text: `您好，${task.user.name}。\n\n任务「${task.title}」已到提醒时间。\n${plainContent ? `任务内容：${plainContent}\n` : ''}\n请及时处理。`,
            html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827;">
              <h2 style="margin:0 0 12px;">任务提醒</h2>
              <p>您好，${task.user.name}：</p>
              <p>任务 <strong>${task.title}</strong> 已到提醒时间。</p>
              ${plainContent ? `<p>任务内容：${plainContent}</p>` : ''}
              <p>请及时处理。</p>
            </div>`,
          });

          await prisma.task.update({
            where: { id: task.id },
            data: { reminderFired: true },
          });

          await prisma.appNotification.create({
            data: {
              userId: task.userId,
              message: `任务提醒：${task.title}`,
              type: 'INFO',
              read: false,
            },
          });
        } catch (err) {
          console.error(`[Cron] Task reminder email failed for task ${task.id}:`, err);
        }
      }
    } catch (err) {
      console.error('[Cron] Task reminder email scan failed:', err);
    }
  });

  console.log(`[Cron] Task reminder email scheduled: ${TASK_REMINDER_CRON}`);
}
