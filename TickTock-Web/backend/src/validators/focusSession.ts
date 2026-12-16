import { z } from 'zod';

export const createFocusSessionSchema = z.object({
  taskId: z.string().optional().nullable(),
  startedAt: z.string().min(1),
  duration: z.number().int().min(1),
  completed: z.boolean(),
});
