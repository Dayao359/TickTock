import { z } from 'zod';

export const createAnnouncementSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().min(1),
  targetUserIds: z.array(z.string()).optional().nullable(),
  status: z
    .string()
    .transform((s) => s.toUpperCase())
    .pipe(z.enum(['DRAFT', 'PUBLISHED']))
    .optional(),
});

export const updateAnnouncementSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  content: z.string().min(1).optional(),
  targetUserIds: z.array(z.string()).optional().nullable(),
});
