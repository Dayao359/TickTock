import { prisma } from '../../src/prisma';
import { AuthService } from '../../src/services/authService';
import { createRefreshSession, rotateRefreshSession, revokeCurrentRefreshSession } from '../../src/services/refreshSessionService';

vi.mock('../../src/prisma', () => {
  const db = {
    refreshSession: { create: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
    user: { findUnique: vi.fn(), update: vi.fn() },
    $transaction: (run: (db: unknown) => Promise<unknown>) => run(db),
  };
  return { prisma: db };
});
vi.mock('../../src/utils/password', () => ({ comparePassword: async () => true, hashPassword: async () => 'fixture' }));
vi.mock('../../src/utils/jwt', () => ({ signAccessToken: () => 'fixture' }));

const sessions = prisma.refreshSession as unknown as Record<string, import('vitest').Mock>;
const lookup = prisma.user.findUnique as import('vitest').Mock;
const day = 86400000;
beforeEach(() => {
  vi.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));
  vi.clearAllMocks();
  sessions.updateMany.mockResolvedValue({ count: 1 });
  lookup.mockResolvedValue({ id: 'one', status: 'ACTIVE' });
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

async function start(type: 'ADMIN' | 'USER' = 'USER', id = 'one') {
  const initial = await createRefreshSession(type, id);
  const row = { id: 'row', ...sessions.create.mock.calls[0][0].data, revokedAt: null };
  sessions.findUnique.mockResolvedValue(row);
  expect(row.expiresAt).toEqual(initial.expiresAt);
  return { initial, row };
}

it.each([
  ['USER', 'one', 30], ['ADMIN', 'admin', 7], ['USER', 'admin:one', 7],
] as const)('applies the correct lifetime to %s %s', async (type, id, days) => {
  const { initial, row } = await start(type, id);
  const now = Date.now();
  expect(initial.expiresAt.getTime()).toBe(now + days * day);
  vi.setSystemTime(now + 6 * day);
  const rotated = await rotateRefreshSession(type, initial.token);
  expect(rotated.expiresAt.getTime()).toBe(now + (days === 30 ? 36 : 7) * day);
  expect(sessions.create.mock.calls[1][0].data).toMatchObject({ familyId: row.familyId, expiresAt: rotated.expiresAt });
  expect(sessions.updateMany.mock.calls[0][0].where).toMatchObject({ revokedAt: null, tokenHash: row.tokenHash });
});

it('does not consume a valid seven-day session on a transient lookup failure', async () => {
  const { initial, row } = await start();
  row.expiresAt = new Date(Date.now() + 7 * day);
  lookup.mockRejectedValueOnce(Error('transient'));
  await expect(AuthService.userRefreshToken(initial.token)).rejects.toThrow('transient');
  expect(sessions.updateMany).not.toHaveBeenCalled();
  const next = await AuthService.userRefreshToken(initial.token);
  expect(next.refreshExpiresAt.getTime()).toBe(Date.now() + 30 * day);
});

it.each(['expired', 'revoked', 'replay', 'race', 'disabled'])('rejects %s without issuing a successor', async kind => {
  const { initial, row } = await start();
  if (kind === 'expired') vi.setSystemTime(initial.expiresAt);
  if (kind === 'revoked' || kind === 'replay') row.revokedAt = new Date();
  if (kind === 'replay') row.replacedByHash = 'replacement';
  if (kind === 'race') sessions.updateMany.mockResolvedValueOnce({ count: 0 });
  if (kind === 'disabled') lookup.mockResolvedValueOnce({ status: 'DISABLED' });
  await expect(AuthService.userRefreshToken(initial.token)).rejects.toMatchObject({ statusCode: 401 });
  expect(sessions.create).toHaveBeenCalledTimes(1);
  if (kind === 'replay' || kind === 'race')
    expect(sessions.updateMany.mock.calls.at(-1)![0].where).toEqual({ familyId: row.familyId, revokedAt: null });
  if (kind === 'disabled')
    expect(sessions.updateMany.mock.calls[0][0].where.userId.in).toEqual(['one']);
});

it('revokes the family on logout and all sessions on password change', async () => {
  const { initial, row } = await start();
  await revokeCurrentRefreshSession('USER', initial.token);
  expect(sessions.updateMany.mock.calls[0][0].where.familyId).toBe(row.familyId);
  await AuthService.resetPassword('one', 'before', 'after');
  expect(sessions.updateMany.mock.calls[1][0].where).toMatchObject({ userId: { in: ['one'] }, revokedAt: null });
});
