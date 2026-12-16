import { prisma } from '../prisma';

export const logOperation = async (
  adminId: string,
  adminEmail: string,
  action: string,
  targetId: string | null,
  targetType: string | null,
  ip: string,
  detail?: string,
) => {
  try {
    await prisma.operationLog.create({
      data: {
        adminId,
        adminEmail,
        action,
        targetId,
        targetType,
        ip: ip || 'unknown',
        detail: detail || null,
      },
    });
  } catch (error) {
    console.error('Failed to log operation:', error);
  }
};
