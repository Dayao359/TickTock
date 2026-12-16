import { z } from 'zod';

export const createAdminSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  password: z.string().min(6).optional(),
  role: z.enum(['SUPER', 'NORMAL']).optional(),
});

export const updateAdminSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: z.enum(['SUPER', 'NORMAL']).optional(),
  status: z.enum(['ACTIVE', 'DISABLED']).optional(),
  password: z.string().min(6).optional(),
});

export const batchUserSchema = z.object({
  ids: z.array(z.string()).min(1),
  action: z.enum(['enable', 'disable', 'delete']),
});

export const updateUserStatusSchema = z.object({
  status: z
    .string()
    .transform((s) => s.toUpperCase())
    .pipe(z.enum(['ACTIVE', 'PENDING', 'DISABLED'])),
});

export const resetUserPasswordSchema = z.object({
  newPassword: z.string().refine(
    value => value.trim().length >= 16 && Buffer.byteLength(value, 'utf8') <= 72 && !/[\r\n\0]/.test(value),
    '新密码至少 16 个字符，最多 72 个 UTF-8 字节，且不能含有换行符或空字符',
  ),
});
