import { z } from 'zod';

export const updateSettingsSchema = z.object({
  defaultGroups: z.array(z.string()).optional(),
  focusWorkDuration: z.number().int().min(1).optional(),
  focusShortBreak: z.number().int().min(1).optional(),
  focusLongBreak: z.number().int().min(1).optional(),
  trashAutoClearDays: z.number().int().min(1).optional(),
});
