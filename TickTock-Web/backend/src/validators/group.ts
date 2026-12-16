import { z } from 'zod';

export const createGroupSchema = z.object({
  label: z.string().min(1).max(50),
  color: z.string().min(1).max(20),
});

export const updateGroupSchema = z.object({
  label: z.string().min(1).max(50).optional(),
  color: z.string().min(1).max(20).optional(),
});
