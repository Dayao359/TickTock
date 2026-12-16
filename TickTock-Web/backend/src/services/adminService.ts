import { prisma } from '../prisma';
import { generateRandomPassword, hashPassword } from '../utils/password';
import { logOperation } from '../utils/operationLog';
import { AppError } from '../utils/AppError';
import { AdminRole } from '@prisma/client';
import { revokeRefreshSessionsForSubject } from './refreshSessionService';
import { adminProfileId } from './frontendAccount';

export class AdminService {
  /**
   * 查询所有管理员（排除密码）
   */
  static async listAdmins(currentRole: string) {
    if (currentRole !== 'SUPER') {
      throw new AppError(403, 'Only SUPER admin can view admins', 'FORBIDDEN');
    }

    const admins = await prisma.admin.findMany({
      orderBy: { createdAt: 'desc' },
    });

    return admins.map(({ password, ...rest }) => rest);
  }

  /**
   * 创建管理员
   */
  static async createAdmin(
    currentAdminId: string,
    currentAdminEmail: string,
    currentRole: string,
    data: { email: string; name: string; password?: string; role?: string },
    ip: string,
  ) {
    if (currentRole !== 'SUPER') {
      throw new AppError(403, 'Only SUPER admin can create admins', 'FORBIDDEN');
    }

    const existing = await prisma.admin.findUnique({ where: { email: data.email } });
    if (existing) {
      throw new AppError(400, 'Admin email already exists', 'EMAIL_EXISTS');
    }

    const initialPassword = data.password ? null : generateRandomPassword();
    const hashedPassword = await hashPassword(data.password || initialPassword!);

    const admin = await prisma.admin.create({
      data: {
        email: data.email,
        name: data.name,
        password: hashedPassword,
        role: (data.role as AdminRole) || 'NORMAL',
      },
    });

    await logOperation(currentAdminId, currentAdminEmail, 'admin_create', admin.id, 'system', ip);

    const { password: _, ...safeAdmin } = admin;
    return { admin: safeAdmin, initialPassword };
  }

  /**
   * 更新管理员
   */
  static async updateAdmin(
    currentAdminId: string,
    currentAdminEmail: string,
    currentRole: string,
    targetId: string,
    data: { name?: string; role?: string; status?: string; password?: string },
    ip: string,
  ) {
    if (currentRole !== 'SUPER') {
      throw new AppError(403, 'Only SUPER admin can update admins', 'FORBIDDEN');
    }

    const existingAdmin = await prisma.admin.findUnique({ where: { id: targetId } });
    if (!existingAdmin) {
      throw new AppError(404, 'Admin not found', 'ADMIN_NOT_FOUND');
    }

    const updateData: Record<string, any> = { name: data.name, role: data.role, status: data.status };
    if (data.password) {
      updateData.password = await hashPassword(data.password);
    }

    const shouldRevokeSessions =
      Boolean(data.password) ||
      (data.role !== undefined && data.role !== existingAdmin.role) ||
      (data.status !== undefined && data.status !== 'ACTIVE');

    const admin = await prisma.$transaction(async (tx) => {
      const updatedAdmin = await tx.admin.update({
        where: { id: targetId },
        data: updateData,
      });
      if (shouldRevokeSessions) {
        await revokeRefreshSessionsForSubject(tx, 'ADMIN', targetId);
        await revokeRefreshSessionsForSubject(tx, 'USER', adminProfileId(targetId));
      }
      return updatedAdmin;
    });

    await logOperation(currentAdminId, currentAdminEmail, 'admin_update', admin.id, 'system', ip);

    const { password: _, ...safeAdmin } = admin;
    return safeAdmin;
  }

  /**
   * 删除管理员
   */
  static async deleteAdmin(
    currentAdminId: string,
    currentAdminEmail: string,
    currentRole: string,
    targetId: string,
    ip: string,
  ) {
    if (currentRole !== 'SUPER') {
      throw new AppError(403, 'Only SUPER admin can delete admins', 'FORBIDDEN');
    }

    if (targetId === currentAdminId) {
      throw new AppError(400, 'Cannot delete yourself', 'CANNOT_DELETE_SELF');
    }

    await prisma.$transaction(async (tx) => {
      await revokeRefreshSessionsForSubject(tx, 'USER', adminProfileId(targetId));
      await tx.admin.delete({ where: { id: targetId } });
    });
    await logOperation(currentAdminId, currentAdminEmail, 'admin_delete', targetId, 'system', ip);

    return null;
  }
}
