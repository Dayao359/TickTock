import { prisma } from '../prisma';

export class LogService {
  /**
   * 管理员：查询操作日志（分页+筛选）
   */
  static async listLogs(
    skip: number,
    take: number,
    page: number,
    filters: { adminEmail?: string; actionType?: string; search?: string },
  ) {
    const where: Record<string, any> = {};
    if (filters.adminEmail) where.adminEmail = { contains: String(filters.adminEmail) };
    if (filters.actionType) where.action = String(filters.actionType);
    if (filters.search) {
      where.OR = [
        { adminEmail: { contains: String(filters.search) } },
        { action: { contains: String(filters.search) } },
        { targetId: { contains: String(filters.search) } },
      ];
    }

    const [logs, total] = await Promise.all([
      prisma.operationLog.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.operationLog.count({ where }),
    ]);

    return { data: logs, total, page };
  }
}
