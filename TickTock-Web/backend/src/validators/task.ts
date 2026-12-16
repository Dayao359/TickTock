import { z } from 'zod';

const scheduleFields = {
  repeatDays: z.number().int().min(0).max(127).optional(),
  repeatAnchor: z.number().int().min(1).max(31).optional().nullable(),
  scheduleZone: z.string().max(80).refine(zone => {
    try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; }
  }).optional().nullable(),
};
export const createTaskSchema = z.object({
  ...scheduleFields,
  title: z.string().min(1).max(200),
  content: z.string().max(10000).optional().nullable(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  priority: z.enum(['HIGH', 'MEDIUM', 'LOW', 'NONE']).optional(),
  repeat: z.enum(['NONE', 'DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY']).optional(),
  reminder: z.string().optional().nullable(),
  tags: z.array(z.string()).optional().nullable(),
  subtasks: z.array(z.any()).optional().nullable(),
  attachments: z.array(z.string().regex(/^tt-image:[a-f0-9]{64}$/)).max(100).optional(),
  groupId: z.string().optional().nullable(),
});

export const updateTaskSchema = z.object({
  ...scheduleFields,
  title: z.string().min(1).max(200).optional(),
  content: z.string().max(10000).optional().nullable(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable(),
  priority: z.enum(['HIGH', 'MEDIUM', 'LOW', 'NONE']).optional(),
  completed: z.boolean().optional(),
  deleted: z.boolean().optional(),
  pinned: z.boolean().optional(),
  repeat: z.enum(['NONE', 'DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY']).optional(),
  reminder: z.string().optional().nullable(),
  reminderFired: z.boolean().optional(),
  tags: z.array(z.string()).optional().nullable(),
  subtasks: z.array(z.any()).optional().nullable(),
  attachments: z.array(z.string().regex(/^tt-image:[a-f0-9]{64}$/)).max(100).optional(),
  groupId: z.string().optional().nullable(),
});
