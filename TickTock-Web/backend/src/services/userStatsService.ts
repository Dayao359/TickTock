import { prisma } from '../prisma';
import dayjs from 'dayjs';

export class UserStatsService {
  /**
   * 获取用户综合统计数据
   */
  static async getStats(userId: string, days: 7 | 30 = 7) {
    const now = dayjs();
    const todayStr = now.format('YYYY-MM-DD');
    const weekStart = now.startOf('week').toDate();
    const firstDay = now.subtract(days - 1, 'day').startOf('day');
    const dates = Array.from({ length: days }, (_, i) =>
      firstDay.add(i, 'day').format('YYYY-MM-DD'),
    );

    // 任务总览
    const [totalTasks, completedTasks, deletedTasks, todayTasks, todayCompleted] = await Promise.all([
      prisma.task.count({ where: { userId, deleted: false } }),
      prisma.task.count({ where: { userId, deleted: false, completed: true } }),
      prisma.task.count({ where: { userId, deleted: true } }),
      prisma.task.count({ where: { userId, deleted: false, date: todayStr } }),
      prisma.task.count({ where: { userId, deleted: false, completed: true, date: todayStr } }),
    ]);

    const [completions, recentSessions] = await Promise.all([
      prisma.task.groupBy({
        by: ['date'],
        where: { userId, deleted: false, completed: true, date: { gte: dates[0], lte: todayStr } },
        _count: true,
      }),
      prisma.focusSession.findMany({
        where: { userId, startedAt: { gte: firstDay.toDate(), lt: now.add(1, 'day').startOf('day').toDate() } },
        select: { startedAt: true, duration: true },
      }),
    ]);
    const completionsByDate = new Map(completions.map(({ date, _count }) => [date, _count]));
    const dailyCompletion = dates.map((date) => ({ date, count: completionsByDate.get(date) ?? 0 }));
    const focusSecondsByDate = new Map<string, number>();
    for (const { startedAt, duration } of recentSessions) {
      const date = dayjs(startedAt).format('YYYY-MM-DD');
      focusSecondsByDate.set(date, (focusSecondsByDate.get(date) ?? 0) + duration);
    }
    const dailyFocus = dates.map((date) => ({
      date,
      seconds: focusSecondsByDate.get(date) ?? 0,
      minutes: Math.floor((focusSecondsByDate.get(date) ?? 0) / 60),
    }));

    // 近 4 周每周完成数
    const weeklyCompletion = [];
    for (let i = 3; i >= 0; i--) {
      const wStart = now.subtract(i, 'week').startOf('week');
      const wEnd = wStart.endOf('week');
      const count = await prisma.task.count({
        where: {
          userId,
          deleted: false,
          completed: true,
          date: { gte: wStart.format('YYYY-MM-DD'), lte: wEnd.format('YYYY-MM-DD') },
        },
      });
      weeklyCompletion.push({
        week: wStart.format('MM/DD') + '-' + wEnd.format('MM/DD'),
        count,
      });
    }

    // 专注统计
    const [totalFocusSessions, weekFocusSessions, todayFocusSessions] = await Promise.all([
      prisma.focusSession.aggregate({
        where: { userId },
        _sum: { duration: true },
        _count: true,
      }),
      prisma.focusSession.aggregate({
        where: { userId, startedAt: { gte: weekStart } },
        _sum: { duration: true },
        _count: true,
      }),
      prisma.focusSession.aggregate({
        where: {
          userId,
          startedAt: { gte: now.startOf('day').toDate() },
        },
        _sum: { duration: true },
        _count: true,
      }),
    ]);

    // 按优先级统计
    const priorityStats = await prisma.task.groupBy({
      by: ['priority'],
      where: { userId, deleted: false },
      _count: true,
    });

    return {
      tasks: {
        total: totalTasks,
        completed: completedTasks,
        deleted: deletedTasks,
        completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        today: { total: todayTasks, completed: todayCompleted },
      },
      focus: {
        totalMinutes: Math.floor((totalFocusSessions._sum.duration || 0) / 60),
        totalSessions: totalFocusSessions._count,
        weekMinutes: Math.floor((weekFocusSessions._sum.duration || 0) / 60),
        weekSessions: weekFocusSessions._count,
        todayMinutes: Math.floor((todayFocusSessions._sum.duration || 0) / 60),
        todaySessions: todayFocusSessions._count,
      },
      charts: {
        dailyCompletion,
        weeklyCompletion,
        dailyFocus,
        priorityDistribution: priorityStats.map((p) => ({
          priority: p.priority,
          count: p._count,
        })),
      },
    };
  }
}
