import { z } from 'zod';

export const createCountdownSchema = z.object({
  title: z.string().min(1).max(200),
  targetDate: z.string().min(1),
  color: z.string().min(1).max(20),
});

export const updateCountdownSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  targetDate: z.string().min(1).optional(),
  color: z.string().min(1).max(20).optional(),
});
