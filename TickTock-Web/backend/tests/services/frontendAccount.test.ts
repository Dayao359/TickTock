import { Prisma } from '@prisma/client';
import {
  authenticateFrontendUser,
  findActiveFrontendUser,
  requireUserManagedPassword,
} from '../../src/services/frontendAccount';
import { prisma } from '../../src/prisma';
import { hashPassword } from '../../src/utils/password';

vi.mock('../../src/prisma', () => ({
  prisma: {
    user: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    admin: { findUnique: vi.fn(), findMany: vi.fn() },
  },
}));

const db = vi.mocked(prisma, { deep: true });
const admin = {
  id: 'owner',
  email: 'owner@example.test',
  name: 'Owner',
  status: 'ACTIVE' as const,
  role: 'NORMAL' as const,
  createdAt: new Date(),
  lastLoginAt: null,
  password: '',
};
const profile = {
  id: 'admin:owner',
  email: admin.email,
  name: admin.name,
  avatar: null,
  status: 'ACTIVE' as const,
  password: '',
  createdAt: new Date(),
  lastLoginAt: null,
  lastLoginIp: null,
  resetCode: null,
  resetCodeExpiresAt: null,
};

beforeAll(async () => {
  admin.password = await hashPassword('owner-password');
});
beforeEach(() => {
  vi.resetAllMocks();
  db.admin.findUnique.mockResolvedValue(admin);
  db.user.findUnique.mockResolvedValue(null);
  db.user.create.mockResolvedValue(profile);
});

test('first login creates a personal workspace only after verifying the admin password', async () => {
  await expect(authenticateFrontendUser(admin.email, 'wrong')).rejects.toMatchObject({ statusCode: 401 });
  expect(db.user.create).not.toHaveBeenCalled();
  await expect(authenticateFrontendUser(admin.email, 'owner-password')).resolves.toEqual(profile);
  expect(db.user.create).toHaveBeenCalledWith({
    data: {
      id: profile.id,
      email: admin.email,
      name: admin.name,
      status: 'ACTIVE',
      password: '',
    },
  });
});

test('concurrent first logins reuse the workspace created by the other login', async () => {
  db.user.create.mockRejectedValue(
    new Prisma.PrismaClientKnownRequestError('Duplicate', { code: 'P2002', clientVersion: '5' }),
  );
  db.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(profile);
  await expect(authenticateFrontendUser(admin.email, 'owner-password')).resolves.toEqual(profile);
});

test('a disabled owner cannot log in by workspace name or keep using a user session', async () => {
  db.user.findFirst.mockResolvedValue(profile);
  db.user.findUnique.mockResolvedValue(profile);
  db.admin.findUnique.mockResolvedValue({ ...admin, status: 'DISABLED' });
  await expect(authenticateFrontendUser(profile.name, 'owner-password')).rejects.toMatchObject({ statusCode: 401 });
  await expect(findActiveFrontendUser(profile.id)).resolves.toBeNull();
  expect(db.user.create).not.toHaveBeenCalled();
});

test('an independent account with the same email keeps its data and password', async () => {
  const existing = { ...profile, id: 'independent', password: await hashPassword('personal-password') };
  db.user.findUnique.mockResolvedValue(existing);
  await expect(authenticateFrontendUser(admin.email, 'personal-password')).resolves.toEqual(existing);
  await expect(authenticateFrontendUser(admin.email, 'owner-password')).rejects.toMatchObject({ statusCode: 409 });
  expect(db.user.create).not.toHaveBeenCalled();
});

test('user-side password management cannot change admin credentials', () => {
  expect(() => requireUserManagedPassword(profile.id)).toThrow('请在管理后台管理此账号的密码');
  expect(() => requireUserManagedPassword('independent')).not.toThrow();
});
