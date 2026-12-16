import { prisma } from '../prisma';
import { logOperation } from '../utils/operationLog';
import {
  emitAnnouncementToAdmins,
  emitAnnouncementToUser,
  emitNotificationToUser,
} from '../realtime/socketServer';

export class AnnouncementService {
  private static async pushAnnouncementRealtime(announcement: {
    id: string;
    title: string;
    content: string;
    publishedAt: Date | null;
  }) {
    const activeUsers = await prisma.user.findMany({
      where: { status: 'ACTIVE' },
      select: { id: true },
    });

    if (activeUsers.length > 0) {
      await prisma.appNotification.createMany({
        data: activeUsers.map((u) => ({
          userId: u.id,
          message: `【系统公告】${announcement.title}`,
          type: 'INFO',
          read: false,
        })),
      });

      for (const user of activeUsers) {
        emitNotificationToUser(user.id, {
          message: `【系统公告】${announcement.title}`,
          type: 'INFO',
        });
        emitAnnouncementToUser(user.id, {
          id: announcement.id,
          title: announcement.title,
          content: announcement.content,
          publishedAt: announcement.publishedAt ? announcement.publishedAt.toISOString() : null,
        });
      }
    }

    emitAnnouncementToAdmins({
      id: announcement.id,
      title: announcement.title,
      content: announcement.content,
      publishedAt: announcement.publishedAt ? announcement.publishedAt.toISOString() : null,
    });
  }

  /**
   * 用户：查询已发布给自己的公告
   */
  static async listUserAnnouncements(userId: string) {
    const allPublished = await prisma.announcement.findMany({
      where: {
        status: 'PUBLISHED',
      },
      orderBy: { publishedAt: 'desc' },
    });

    // Filter announcements targeting this user or targeting all
    const userAnnouncements = allPublished.filter((ann) => {
      if (!ann.targetUserIds) return true; // targeting all
      try {
        const targetIds = JSON.parse(ann.targetUserIds);
        return Array.isArray(targetIds) && targetIds.includes(userId);
      } catch (e) {
        return false;
      }
    });

    return userAnnouncements;
  }

  /**
   * 管理员：分页查询所有公告
   */
  static async adminListAnnouncements(skip: number, take: number, page: number, pageSize: number) {
    const [announcements, total] = await Promise.all([
      prisma.announcement.findMany({
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.announcement.count(),
    ]);

    const formatted = announcements.map((a) => ({
      ...a,
      status: a.status.toLowerCase(),
    }));

    return { data: formatted, total, page, pageSize };
  }

  /**
   * 管理员：创建公告
   */
  static async createAnnouncement(adminId: string, adminEmail: string, data: any, ip: string) {
    const { title, content, targetUserIds, status } = data;

    const announcement = await prisma.announcement.create({
      data: {
        title,
        content,
        targetUserIds: targetUserIds ? JSON.stringify(targetUserIds) : null,
        status: status || 'DRAFT',
        publishAt: null,
        publishedAt: status === 'PUBLISHED' ? new Date() : null,
        createdBy: adminEmail,
      },
    });

    await logOperation(adminId, adminEmail, 'announcement_create', announcement.id, 'announcement', ip);

    if (announcement.status === 'PUBLISHED') {
      await this.pushAnnouncementRealtime(announcement);
    }

    return { ...announcement, status: announcement.status.toLowerCase() };
  }

  /**
   * 管理员：更新公告
   */
  static async updateAnnouncement(adminId: string, adminEmail: string, announcementId: string, data: any, ip: string) {
    const { title, content, targetUserIds } = data;

    const announcement = await prisma.announcement.update({
      where: { id: announcementId },
      data: {
        title,
        content,
        targetUserIds: targetUserIds ? JSON.stringify(targetUserIds) : null,
      },
    });

    await logOperation(adminId, adminEmail, 'announcement_update', announcement.id, 'announcement', ip);

    return announcement;
  }

  /**
   * 管理员：发布公告并推送通知
   */
  static async publishAnnouncement(adminId: string, adminEmail: string, announcementId: string, ip: string) {
    const announcement = await prisma.announcement.update({
      where: { id: announcementId },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });

    await this.pushAnnouncementRealtime(announcement);

    await logOperation(adminId, adminEmail, 'announcement_publish', announcement.id, 'announcement', ip);

    return { ...announcement, status: announcement.status.toLowerCase() };
  }

  /**
   * 管理员：下线公告
   */
  static async offlineAnnouncement(adminId: string, adminEmail: string, announcementId: string, ip: string) {
    const announcement = await prisma.announcement.update({
      where: { id: announcementId },
      data: {
        status: 'OFFLINE',
      },
    });

    await logOperation(adminId, adminEmail, 'announcement_offline', announcement.id, 'announcement', ip);

    return announcement;
  }

  /**
   * 管理员：删除公告
   */
  static async deleteAnnouncement(adminId: string, adminEmail: string, announcementId: string, ip: string) {
    await prisma.announcement.delete({
      where: { id: announcementId },
    });

    await logOperation(adminId, adminEmail, 'announcement_delete', announcementId, 'announcement', ip);

    return { deleted: true };
  }
}
