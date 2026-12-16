import { prisma } from '../prisma';
import { deleteUsersCascade } from '../utils/userCascade';
import { logOperation } from '../utils/operationLog';
import { AppError } from '../utils/AppError';
import { Status } from '@prisma/client';
import { hashPassword } from '../utils/password';
import { revokeRefreshSessionsForSubject } from './refreshSessionService';
import { requireUserManagedPassword } from './frontendAccount';

export class UserService {
  /**
   * 管理员：查询用户列表（分页+筛选）
   */
  static async listUsers(skip: number, take: number, page: number, filters: { search?: string; status?: string }) {
    const where: Record<string, any> = {};
    if (filters.search) {
      where.OR = [{ name: { contains: String(filters.search) } }, { email: { contains: String(filters.search) } }];
    }
    if (filters.status) {
      where.status = String(filters.status).toUpperCase();
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          _count: { select: { tasks: true } },
        },
      }),
      prisma.user.count({ where }),
    ]);

    const formattedUsers = users.map(({ password, ...user }) => ({
      ...user,
      status: user.status.toLowerCase(),
      taskCount: user._count.tasks,
    }));

    return { data: formattedUsers, total, page };
  }

  /**
   * 管理员：查询单个用户详情
   */
  static async getUser(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        tasks: { orderBy: { createdAt: 'desc' } },
        groups: true,
      },
    });

    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    const { password, ...userWithoutPassword } = user;
    return { ...userWithoutPassword, status: user.status.toLowerCase() };
  }

  /**
   * 管理员：查询用户的任务列表
   */
  static async getUserTasks(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');

    const tasks = await prisma.task.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    return tasks.map((t) => ({
      id: t.id,
      title: t.title,
      userId: t.userId,
      priority: t.priority.toLowerCase(),
      date: t.date,
      groupId: t.groupId,
      repeatRule: t.repeat.toLowerCase(),
      status: t.deleted ? 'trash' : t.completed ? 'completed' : 'normal',
      createdAt: t.createdAt,
    }));
  }

  /**
   * 管理员：查询与用户相关的操作日志
   */
  static async getUserLogs(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(404, 'User not found', 'USER_NOT_FOUND');

    const logs = await prisma.operationLog.findMany({
      where: { targetId: userId, targetType: 'user' },
      orderBy: { createdAt: 'desc' },
    });

    return logs;
  }

  /**
   * 管理员：更新用户状态
   */
  static async updateUserStatus(adminId: string, adminEmail: string, userId: string, status: string, ip: string) {
    const user = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { status: status as Status },
      });
      if (updatedUser.status !== 'ACTIVE') {
        await revokeRefreshSessionsForSubject(tx, 'USER', userId);
      }
      return updatedUser;
    });

    await logOperation(adminId, adminEmail, `user_${status.toLowerCase()}`, user.id, 'user', ip);

    return { id: user.id, status: user.status.toLowerCase() };
  }

  /**
   * 管理员：删除用户（级联）
   */
  static async deleteUser(adminId: string, adminEmail: string, userId: string, ip: string) {
    await prisma.$transaction(deleteUsersCascade(userId));
    await logOperation(adminId, adminEmail, 'user_delete', userId, 'user', ip);
    return null;
  }

  /**
   * 管理员：批量操作用户
   */
  static async batchUsers(adminId: string, adminEmail: string, ids: string[], action: string, ip: string) {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new AppError(400, 'Ids array is required', 'INVALID_PARAMS');
    }

    if (action === 'enable' || action === 'disable') {
      const status = action === 'enable' ? 'ACTIVE' : 'DISABLED';
      await prisma.$transaction(async (tx) => {
        await tx.user.updateMany({
          where: { id: { in: ids } },
          data: { status },
        });
        if (action === 'disable') {
          await revokeRefreshSessionsForSubject(tx, 'USER', ids);
        }
      });
      await logOperation(adminId, adminEmail, `batch_user_${action}`, null, 'user', ip, JSON.stringify({ ids }));
    } else if (action === 'delete') {
      await prisma.$transaction(deleteUsersCascade(ids));
      await logOperation(adminId, adminEmail, 'batch_user_delete', null, 'user', ip, JSON.stringify({ ids }));
    } else {
      throw new AppError(400, 'Invalid action', 'INVALID_ACTION');
    }

    return null;
  }

  /**
   * 管理员：重置用户密码
   */
  static async resetUserPassword(adminId: string, adminEmail: string, userId: string, newPassword: string, ip: string) {
    requireUserManagedPassword(userId);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError(404, '用户不存在', 'USER_NOT_FOUND');

    const hashed = await hashPassword(newPassword);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { password: hashed } });
      await revokeRefreshSessionsForSubject(tx, 'USER', userId);
    });
    await logOperation(adminId, adminEmail, 'reset_user_password', userId, 'user', ip);

    return { message: '密码已重置' };
  }
}
