import { z } from 'zod';

const session = z.object({
  type: z.literal('focus').optional(),
  taskId: z.string().optional().nullable(),
  startedAt: z.string().min(1),
  duration: z.number().int().min(1),
  completed: z.boolean(),
});

const validDuration = (data: z.infer<typeof session>) => data.completed || data.duration >= 60;
const message = { path: ['duration'], message: '提前结束的专注需满 1 分钟' };
export const createFocusSessionSchema = session.refine(validDuration, message);
export const saveFocusSessionSchema = session.extend({ accountId: z.string().min(1) }).refine(validDuration, message);

// Local sync and backups replay existing records, including early stops predating the 60-second rule.
export const importFocusSessionSchema = session.extend({
  startedAt: z.string().datetime(),
  taskId: z.string().uuid().nullable(),
});
