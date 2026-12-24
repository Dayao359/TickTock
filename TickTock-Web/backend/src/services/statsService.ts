import { prisma } from '../prisma';
import { generateTrend } from '../utils/trendData';
import { getOrSetCache } from '../redis/cache';

export class StatsService {
  /**
   * 管理员：获取看板总计数据
   */
  static async getDashboardStats() {
    return getOrSetCache('stats:dashboard', async () => {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const startOf7DaysAgo = new Date();
      startOf7DaysAgo.setDate(startOf7DaysAgo.getDate() - 7);

      const [totalUsers, newUsersToday, activeUsers7d, totalTasks, completedTasksToday, tasksByPriority, tasksByRepeat] =
        await Promise.all([
          prisma.user.count(),
          prisma.user.count({ where: { createdAt: { gte: startOfToday } } }),
          prisma.user.count({ where: { lastLoginAt: { gte: startOf7DaysAgo } } }),
          prisma.task.count(),
          prisma.task.count({ where: { completed: true, updatedAt: { gte: startOfToday } } }),
          prisma.task.groupBy({ by: ['priority'], _count: { id: true } }),
          prisma.task.groupBy({ by: ['repeat'], _count: { id: true } }),
        ]);

      const priorityDistribution = { HIGH: 0, MEDIUM: 0, LOW: 0, NONE: 0 };
      tasksByPriority.forEach((t) => {
        if (t.priority in priorityDistribution) {
          (priorityDistribution as any)[t.priority] = t._count.id;
        }
      });

      const repeatDistribution = { NONE: 0, DAILY: 0, WEEKDAY: 0, WEEKLY: 0, MONTHLY: 0, YEARLY: 0, COMPLETION: 0 };
      tasksByRepeat.forEach((t) => {
        if (t.repeat in repeatDistribution) {
          (repeatDistribution as any)[t.repeat] = t._count.id;
        }
      });

      return {
        totalUsers,
        newUsersToday,
        activeUsers7d,
        totalTasks,
        completedTasksToday,
        priorityDistribution,
        repeatDistribution,
      };
    });
  }

  /**
   * 管理员：获取用户增长趋势
   */
  static async getUsersTrend(daysStr: any) {
    const days = parseInt(daysStr as string) || 30;
    return getOrSetCache(`stats:users-trend:${days}`, async () => {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      const users = await prisma.user.findMany({
        where: { createdAt: { gte: startDate } },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
      });

      return generateTrend(users, days);
    });
  }

  /**
   * 管理员：获取任务增长趋势
   */
  static async getTasksTrend(daysStr: any) {
    const days = parseInt(daysStr as string) || 30;
    return getOrSetCache(`stats:tasks-trend:${days}`, async () => {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - days);

      const tasks = await prisma.task.findMany({
        where: { createdAt: { gte: startDate } },
        select: { createdAt: true },
        orderBy: { createdAt: 'asc' },
      });

      return generateTrend(tasks, days);
    });
  }

  /**
   * 管理员：获取完成任务最多的活跃用户Top 10
   */
  static async getTopUsers() {
    return getOrSetCache('stats:top-users', async () => {
      const users = await prisma.user.findMany({
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
          _count: { select: { tasks: { where: { completed: true } } } },
        },
        orderBy: { tasks: { _count: 'desc' } },
        take: 10,
      });

      return users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        createdAt: u.createdAt,
        completedCount: u._count.tasks,
      }));
    });
  }
}
