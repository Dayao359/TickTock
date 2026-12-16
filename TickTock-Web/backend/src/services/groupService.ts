import { prisma } from '../prisma';
import { checkOwnership } from '../utils/ownership';
import { AppError } from '../utils/AppError';
import { logOperation } from '../utils/operationLog';

export class GroupService {
  /**
   * 用户：查询所有分组
   */
  static async listGroups(userId: string) {
    const groups = await prisma.taskGroup.findMany({
      where: { userId },
      include: {
        _count: {
          select: { tasks: { where: { deleted: false } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return groups.map((g) => ({
      ...g,
      taskCount: g._count.tasks,
    }));
  }

  static async createGroup(userId: string, data: any) {
    const { label, color } = data;
    const group = await prisma.taskGroup.create({
      data: {
        label,
        color,
        userId,
      },
    });

    return group;
  }

  static async updateGroup(userId: string, groupId: string, data: any) {
    await checkOwnership(prisma.taskGroup, groupId, userId, 'Group');

    const { label, color } = data;
    const group = await prisma.taskGroup.update({
      where: { id: groupId },
      data: { label, color },
    });

    return group;
  }

  /**
   * 用户：删除分组
   * 也会将与该分组关联的任务的分组 ID 设置为空
   */
  static async deleteGroup(userId: string, groupId: string) {
    await checkOwnership(prisma.taskGroup, groupId, userId, 'Group');

    await prisma.$transaction([
      prisma.task.updateMany({
        where: { groupId },
        data: { groupId: null },
      }),
      prisma.taskGroup.delete({
        where: { id: groupId },
      }),
    ]);

    return { deleted: true };
  }

  /**
   * 管理员：查询所有分组
   */
  static async adminListGroups(skip: number, take: number, page: number, pageSize: number, filters: any) {
    const { userId, search } = filters;

    const where: any = {};
    if (userId) where.userId = String(userId);
    if (search) {
      where.OR = [
        { label: { contains: String(search) } },
        { user: { name: { contains: String(search) } } },
        { user: { email: { contains: String(search) } } },
      ];
    }

    const [groups, total] = await Promise.all([
      prisma.taskGroup.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          user: { select: { name: true, email: true } },
          _count: { select: { tasks: true } },
        },
      }),
      prisma.taskGroup.count({ where }),
    ]);

    const formattedGroups = groups.map((g) => ({
      ...g,
      taskCount: g._count.tasks,
    }));

    return { data: formattedGroups, total, page, pageSize };
  }

  /**
   * 管理员：强制删除分组及接触关联
   */
  static async adminDeleteGroup(adminId: string, adminEmail: string, groupId: string, ip: string) {
    // Disconnect tasks from group
    await prisma.task.updateMany({
      where: { groupId },
      data: { groupId: null },
    });

    await prisma.taskGroup.delete({
      where: { id: groupId },
    });

    await logOperation(adminId, adminEmail, 'group_delete', groupId, 'group', ip);

    return null;
  }
}
