import { AdminJwtPayload } from '../utils/jwt';
import { prisma } from '../prisma';
import { createAuthMiddleware } from './createAuth';

export const adminAuth = createAuthMiddleware<AdminJwtPayload, any>({
  payloadIdKey: 'adminId',
  findEntity: (id) => prisma.admin.findUnique({ where: { id } }),
  getStatus: (admin) => admin.status,
  reqKey: 'admin',
});
