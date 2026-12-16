import { prisma } from '../prisma';
import { PrismaPromise } from '@prisma/client';

export function deleteUsersCascade(userIds: string | string[]): PrismaPromise<any>[] {
  const where = typeof userIds === 'string' ? { userId: userIds } : { userId: { in: userIds } };

  const userWhere = typeof userIds === 'string' ? { id: userIds } : { id: { in: userIds } };

  return [
    prisma.task.deleteMany({ where }),
    prisma.taskGroup.deleteMany({ where }),
    prisma.focusSession.deleteMany({ where }),
    prisma.countdownEvent.deleteMany({ where }),
    prisma.appNotification.deleteMany({ where }),
    typeof userIds === 'string'
      ? prisma.user.delete({ where: { id: userIds } })
      : prisma.user.deleteMany({ where: userWhere }),
  ];
}
