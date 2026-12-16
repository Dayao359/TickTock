import cron from 'node-cron';
import { prisma } from '../prisma';
import { deleteExpiredRefreshSessions } from '../services/refreshSessionService';

const TRASH_RETENTION_DAYS = parseInt(process.env.TRASH_RETENTION_DAYS || '30', 10);

/**
 * 每天凌晨 3:00 自动清理超期软删除任务
 */
export function startTrashCleanupCron() {
  cron.schedule('0 3 * * *', async () => {
    try {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - TRASH_RETENTION_DAYS);

      const result = await prisma.task.deleteMany({
        where: {
          deleted: true,
          deletedAt: { lte: cutoff },
        },
      });

      if (result.count > 0) {
        console.log(
          `[Cron] Trash cleanup: permanently deleted ${result.count} tasks older than ${TRASH_RETENTION_DAYS} days`,
        );
      }

      const expiredSessions = await deleteExpiredRefreshSessions();
      if (expiredSessions.count > 0) {
        console.log(`[Cron] Refresh session cleanup: deleted ${expiredSessions.count} expired sessions`);
      }
    } catch (err) {
      console.error('[Cron] Trash cleanup failed:', err);
    }
  });

  console.log(`[Cron] Trash cleanup scheduled: daily at 03:00, retention=${TRASH_RETENTION_DAYS} days`);
}
