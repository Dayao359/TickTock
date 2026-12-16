import { prisma } from '../prisma';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import type { z } from 'zod';
import type { createFocusSessionSchema } from '../validators/focusSession';

type SessionData = z.infer<typeof createFocusSessionSchema>;

export class FocusSessionService {
  static async taskSummary(userId: string, taskId: string) {
    const total = await prisma.focusSession.aggregate({
      where: { userId, taskId },
      _sum: { duration: true },
      _count: true,
    });
    return { seconds: total._sum.duration ?? 0, sessions: total._count };
  }

  /**
   * 用户：查询最近的专注记录
   */
  static async listSessions(userId: string) {
    const sessions = await prisma.focusSession.findMany({
      where: { userId },
      orderBy: { startedAt: 'desc' },
      take: 100,
    });
    return sessions;
  }

  /**
   * 用户：创建新的专注记录
   */
  static async createSession(userId: string, data: SessionData, id?: string) {
    const { taskId, startedAt, duration, completed } = data;
    const session = await prisma.focusSession.create({
      data: {
        id,
        taskId,
        startedAt: new Date(startedAt),
        duration,
        completed,
        userId,
      },
    });
    return session;
  }

  static async saveSession(userId: string, clientId: string, data: SessionData) {
    const id = 'focus_' + createHash('sha256').update(JSON.stringify([userId, clientId.toLowerCase()])).digest('hex');
    try {
      return await this.createSession(userId, data, id);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      return prisma.focusSession.findFirstOrThrow({ where: { id, userId } });
    }
  }
}
