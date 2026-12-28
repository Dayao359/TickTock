import crypto from 'crypto';
import { Prisma, RefreshSubject } from '@prisma/client';
import { prisma } from '../prisma';
import { AppError } from '../utils/AppError';
import { isAdminProfile } from './frontendAccount';

const DAY = 24 * 60 * 60 * 1000;
// Administrators also have a USER-shaped personal workspace. Keep both sessions fixed.
const slides = (type: RefreshSubject, id: string) => type === 'USER' && !isAdminProfile(id);

type RefreshSessionClient = Prisma.TransactionClient | typeof prisma;

export class RefreshReplayError extends Error {
  constructor() {
    super('Refresh token replay detected');
    this.name = 'RefreshReplayError';
  }
}

const createTokenMaterial = () => {
  const token = crypto.randomBytes(48).toString('base64url');
  const tokenHash = hashRefreshToken(token);
  return { token, tokenHash };
};

export const hashRefreshToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

const getSubjectId = (session: { subjectType: RefreshSubject; userId: string | null; adminId: string | null }) => {
  if (session.subjectType === 'USER' && session.userId && !session.adminId) return session.userId;
  if (session.subjectType === 'ADMIN' && session.adminId && !session.userId) return session.adminId;
  return null;
};

const subjectLink = (subjectType: RefreshSubject, subjectId: string) =>
  subjectType === 'USER' ? { userId: subjectId } : { adminId: subjectId };

async function revokeFamily(familyId: string) {
  await prisma.refreshSession.updateMany({
    where: { familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

async function rejectReplay(familyId: string): Promise<never> {
  await revokeFamily(familyId);
  console.warn('[Security] Refresh token replay detected; the token family was revoked');
  throw new AppError(401, 'Refresh token invalid', 'UNAUTHORIZED');
}

export async function createRefreshSession(subjectType: RefreshSubject, subjectId: string) {
  const material = createTokenMaterial();
  const familyId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + (slides(subjectType, subjectId) ? 30 : 7) * DAY);

  await prisma.refreshSession.create({
    data: {
      tokenHash: material.tokenHash,
      familyId,
      subjectType,
      expiresAt,
      ...subjectLink(subjectType, subjectId),
    },
  });

  return { token: material.token, expiresAt };
}

export async function rotateRefreshSession<T = undefined>(
  subjectType: RefreshSubject,
  token: string,
  prepare?: (id: string) => Promise<T>,
) {
  const tokenHash = hashRefreshToken(token);
  const session = await prisma.refreshSession.findUnique({ where: { tokenHash } });

  if (!session || session.subjectType !== subjectType) {
    throw new AppError(401, 'Refresh token invalid', 'UNAUTHORIZED');
  }

  const subjectId = getSubjectId(session);
  if (!subjectId) {
    await revokeFamily(session.familyId);
    throw new AppError(401, 'Refresh token invalid', 'UNAUTHORIZED');
  }

  if (session.revokedAt) {
    if (session.replacedByHash) {
      return rejectReplay(session.familyId);
    }
    throw new AppError(401, 'Refresh token invalid', 'UNAUTHORIZED');
  }

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.refreshSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new AppError(401, 'Refresh token expired', 'UNAUTHORIZED');
  }

  // Finish fallible account lookups and signing before consuming the single-use cookie.
  const prepared = await prepare?.(subjectId);
  const now = new Date();
  if (session.expiresAt <= now) throw new AppError(401, 'Refresh token expired', 'UNAUTHORIZED');
  const expiresAt = slides(subjectType, subjectId) ? new Date(now.getTime() + 30 * DAY) : session.expiresAt;
  const next = createTokenMaterial();

  try {
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.refreshSession.updateMany({
        where: {
          id: session.id,
          tokenHash,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          revokedAt: now,
          lastUsedAt: now,
          replacedByHash: next.tokenHash,
        },
      });

      if (consumed.count !== 1) {
        throw new RefreshReplayError();
      }

      await tx.refreshSession.create({
        data: {
          tokenHash: next.tokenHash,
          familyId: session.familyId,
          subjectType,
          expiresAt,
          ...subjectLink(subjectType, subjectId),
        },
      });
    });
  } catch (error) {
    if (error instanceof RefreshReplayError) {
      return rejectReplay(session.familyId);
    }
    throw error;
  }

  return {
    token: next.token,
    expiresAt,
    subjectId,
    prepared,
  };
}

export async function revokeCurrentRefreshSession(subjectType: RefreshSubject, token?: string) {
  if (!token) return null;

  const tokenHash = hashRefreshToken(token);
  const session = await prisma.refreshSession.findUnique({ where: { tokenHash } });
  if (!session || session.subjectType !== subjectType) return null;

  const subjectId = getSubjectId(session);
  if (!subjectId) return null;

  const now = new Date();
  const revoked = await prisma.refreshSession.updateMany({
    where: { familyId: session.familyId, revokedAt: null },
    data: { revokedAt: now, lastUsedAt: now },
  });

  return revoked.count === 1 ? subjectId : null;
}

export async function revokeRefreshSessionsForSubject(
  client: RefreshSessionClient,
  subjectType: RefreshSubject,
  subjectId: string | string[],
) {
  const ids = Array.isArray(subjectId) ? subjectId : [subjectId];
  if (ids.length === 0) return { count: 0 };

  return client.refreshSession.updateMany({
    where: {
      subjectType,
      revokedAt: null,
      ...(subjectType === 'USER' ? { userId: { in: ids } } : { adminId: { in: ids } }),
    },
    data: { revokedAt: new Date() },
  });
}

export async function deleteExpiredRefreshSessions() {
  return prisma.refreshSession.deleteMany({
    where: { expiresAt: { lte: new Date() } },
  });
}
