import { prisma } from '../prisma';
import { checkOwnership } from '../utils/ownership';

export class CountdownEventService {
  /**
   * 用户：查询所有倒数日事件
   */
  static async listEvents(userId: string) {
    const events = await prisma.countdownEvent.findMany({
      where: { userId },
    });
    return events;
  }

  /**
   * 用户：创建倒数日事件
   */
  static async createEvent(userId: string, data: any) {
    const { title, targetDate, color } = data;
    const event = await prisma.countdownEvent.create({
      data: {
        title,
        targetDate,
        color,
        userId,
      },
    });
    return event;
  }

  /**
   * 用户：更新倒数日事件
   */
  static async updateEvent(userId: string, eventId: string, data: any) {
    await checkOwnership(prisma.countdownEvent, eventId, userId, 'Countdown event');

    const { title, targetDate, color } = data;
    const event = await prisma.countdownEvent.update({
      where: { id: eventId },
      data: { title, targetDate, color },
    });
    return event;
  }

  /**
   * 用户：删除倒数日事件
   */
  static async deleteEvent(userId: string, eventId: string) {
    await checkOwnership(prisma.countdownEvent, eventId, userId, 'Countdown event');

    await prisma.countdownEvent.delete({ where: { id: eventId } });
    return { deleted: true };
  }
}
