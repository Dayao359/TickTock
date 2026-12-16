import { prisma } from '../prisma';
import { checkOwnership } from '../utils/ownership';

export class NotificationService {
  /**
   * 用户：查询通知列表
   */
  static async listNotifications(userId: string, skip: number, take: number, page: number, pageSize: number) {
    const [notifications, total] = await Promise.all([
      prisma.appNotification.findMany({
        where: { userId },
        orderBy: { time: 'desc' },
        skip,
        take,
      }),
      prisma.appNotification.count({ where: { userId } }),
    ]);

    return { data: notifications, total, page, pageSize };
  }

  /**
   * 用户：标记单个通知为已读
   */
  static async markRead(userId: string, notificationId: string) {
    await checkOwnership(prisma.appNotification, notificationId, userId, 'Notification');

    const notification = await prisma.appNotification.update({
      where: { id: notificationId },
      data: { read: true },
    });
    return notification;
  }

  /**
   * 用户：清空所有通知
   */
  static async deleteAll(userId: string) {
    await prisma.appNotification.deleteMany({
      where: { userId },
    });
    return { deleted: true };
  }
}
