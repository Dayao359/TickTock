import { z } from 'zod';
import { completionLimits, type RepeatUnit } from '../utils/taskSchedule';

export const restPolicySchema = z.enum(['none', 'previous', 'next', 'skip']);
export const repeatMonthSchema = z.number().int().min(1).max(12).nullable();
export const repeatRuleSchema = z.enum(['NONE', 'DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'COMPLETION']);
export const repeatUnitSchema = z.enum(['day', 'week', 'month', 'year']);
export const completedAtSchema = z.string().datetime({ offset: true }).nullable();

export function validInterval({ repeatUnit = 'day', repeatInterval = 7 }: {
  repeatUnit?: RepeatUnit; repeatInterval?: number;
}) {
  return Number.isInteger(repeatInterval) && repeatInterval > 0 && repeatInterval <= completionLimits[repeatUnit];
}
const intervalIssue = { path: ['repeatInterval'], message: '重复间隔超出所选单位的范围' };

const scheduleFields = {
  repeat: repeatRuleSchema.optional(),
  repeatUnit: repeatUnitSchema.optional(),
  repeatInterval: z.number().int().positive().max(completionLimits.day).optional(),
  repeatDays: z.number().int().min(0).max(127).optional(),
  repeatAnchor: z.number().int().min(1).max(31).optional().nullable(),
  repeatMonth: repeatMonthSchema.optional(),
  legalWorkday: z.boolean().optional(),
  restPolicy: restPolicySchema.optional(),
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
  reminder: z.string().optional().nullable(),
  tags: z.array(z.string()).optional().nullable(),
  subtasks: z.array(z.any()).optional().nullable(),
  attachments: z.array(z.string().regex(/^tt-image:[a-f0-9]{64}$/)).max(100).optional(),
  groupId: z.string().optional().nullable(),
}).refine(validInterval, intervalIssue);

// Offline uploads reuse the stored fields, never the commands on a single PUT.
export const taskUpdateFields = z.object({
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
  completedAt: completedAtSchema.optional(),
  deleted: z.boolean().optional(),
  pinned: z.boolean().optional(),
  reminder: z.string().optional().nullable(),
  reminderFired: z.boolean().optional(),
  tags: z.array(z.string()).optional().nullable(),
  subtasks: z.array(z.any()).optional().nullable(),
  attachments: z.array(z.string().regex(/^tt-image:[a-f0-9]{64}$/)).max(100).optional(),
  groupId: z.string().optional().nullable(),
}).refine(validInterval, intervalIssue)
  .refine(t => t.completed !== false || t.completedAt == null, { path: ['completedAt'], message: '未完成任务不能带有完成时间' });

const repeatReceipt = z.strictObject({
  id: z.string().min(1).max(191).regex(/^\S+$/),
  createdAt: z.string().datetime({ offset: true }),
});
export type RepeatReceipt = z.infer<typeof repeatReceipt>;

export const updateTaskSchema = taskUpdateFields.safeExtend({
  undoRepeat: repeatReceipt.optional(),
  keepNextOccurrence: z.literal(true).optional(),
}).refine(t => !(t.undoRepeat && t.keepNextOccurrence), {
  path: ['undoRepeat'], message: '不能同时撤销并保留下一期',
}).refine(t => !(t.undoRepeat || t.keepNextOccurrence) || (t.completed === false && !t.deleted), {
  path: ['completed'], message: '仅取消完成时可以指定下一期的处理方式',
});
