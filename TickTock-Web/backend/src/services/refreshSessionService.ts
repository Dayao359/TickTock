import crypto from 'crypto';
import { Prisma, RefreshSubject } from '@prisma/client';
import { prisma } from '../prisma';
import { AppError } from '../utils/AppError';

const REFRESH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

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
  const expiresAt = new Date(Date.now() + REFRESH_SESSION_TTL_MS);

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

export async function rotateRefreshSession(subjectType: RefreshSubject, token: string) {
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

  const now = new Date();
  if (session.expiresAt <= now) {
    await prisma.refreshSession.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: now },
    });
    throw new AppError(401, 'Refresh token expired', 'UNAUTHORIZED');
  }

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
          expiresAt: session.expiresAt,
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
    expiresAt: session.expiresAt,
    subjectId,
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
