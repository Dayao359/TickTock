import { t as tr } from '@/shared/i18n';
import { z } from 'zod';
import { annualSchema } from '../countdown/annualSchema';
import { completionLimits } from '@/shared/lib/taskSchedule';
export const uuid = z.string().uuid();
export const imageId = z.string().regex(/^tt-image:[a-f0-9]{64}$/);
export const profileSchema = z.object({
  id: uuid,
  name: z.string().trim().min(1).max(100),
  avatar: z.union([imageId, z.string().regex(/^tt-avatar:[0-5]:[0-5]$/)]),
});
export type Profile = z.infer<typeof profileSchema>;
const date = z.string().datetime();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const taskSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().max(10000).default(''),
  date: day.or(z.literal('')).default(''),
  priority: z.enum(['HIGH', 'MEDIUM', 'LOW', 'NONE']).default('NONE'),
  repeat: z.enum(['NONE', 'DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'COMPLETION']).default('NONE'),
  repeatDays: z.number().int().min(0).max(127).default(0),
  repeatAnchor: z.number().int().min(1).max(31).nullable().default(null),
  repeatMonth: z.number().int().min(1).max(12).nullable().default(null),
  repeatInterval: z.number().int().min(1).max(365).default(7),
  repeatUnit: z.enum(['day', 'week', 'month', 'year']).default('day'),
  repeatPristine: z.boolean().optional(),
  legalWorkday: z.boolean().default(false),
  restPolicy: z.enum(['none', 'previous', 'next', 'skip']).default('none'),
  scheduleZone: z.string().max(80).refine(v => {
    try { new Intl.DateTimeFormat('en', { timeZone: v }); return true; } catch { return false; }
  }).nullable().default(null),
  groupId: uuid.nullable().default(null),
  tags: z.array(z.string()).default([]),
  subtasks: z
    .array(z.object({ id: z.string(), title: z.string(), completed: z.boolean() }))
    .default([]),
  attachments: z.array(imageId).default([]),
  reminder: z.string().nullable().default(null),
  completed: z.boolean().default(false),
  completedAt: date.nullable().default(null),
  deleted: z.boolean().default(false),
  pinned: z.boolean().default(false),
  reminderFired: z.boolean().default(false),
  sourceId: uuid.nullable().default(null),
  deletedAt: date.nullable().default(null),
  createdAt: date,
  order: z.number().int().nonnegative().optional(),
}).refine(task => task.repeatInterval <= completionLimits[task.repeatUnit], { path: ['repeatInterval'] });
export const habitSchema = z.object({
  name: z.string().min(1).max(80),
  color: z.string().regex(/^#[\da-f]{6}$/i),
  icon: z.enum([
    'book-outline',
    'walk-outline',
    'water-outline',
    'moon-outline',
    'leaf-outline',
    'star-outline',
  ]),
  countMode: z.enum(['daily', 'total', 'weekly']),
  dayMode: z.enum(['streak', 'cumulative']),
  targetCount: z.number().int().min(1).max(9999),
  targetDays: z.number().int().min(0).max(9999),
  reward: z.string().max(180),
  timeZone: z.string().refine((s) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: s });
      return true;
    } catch {
      return false;
    }
  }),
  entries: z.array(z.object({ id: z.string().min(1).max(80), day })).default([]),
  completedAt: date.nullable().default(null),
  claimedAt: date.nullable().default(null),
  keepCompletionAfterGoalEdit: z.boolean().optional(),
}).refine(h => h.countMode === 'weekly' ? h.targetCount <= 7 : h.targetDays > 0);
export const schemas = {
  groups: z.object({ label: z.string().min(1).max(50), color: z.string().max(20) }),
  tasks: taskSchema,
  'focus-sessions': z.object({
    startedAt: date,
    duration: z.number().int().positive(),
    completed: z.boolean(),
    taskId: uuid.nullable().default(null),
  }),
  'countdown-events': z.object({
    title: z.string().min(1).max(200),
    targetDate: z.string().min(1),
    annual: annualSchema.nullish(),
    color: z.string().max(20),
  }),
  habits: habitSchema,
  notifications: z.object({
    message: z.string(),
    type: z.enum(['info', 'success', 'warning']),
    time: date,
    read: z.boolean(),
  }),
};
export const kinds = [
  'groups',
  'tasks',
  'focus-sessions',
  'countdown-events',
  'habits',
  'notifications',
] as const;
export type Kind = (typeof kinds)[number];
export const recordSchema = z
  .object({
    kind: z.enum(kinds),
    id: uuid,
    revision: uuid,
    value: z.record(z.string(), z.unknown()).nullable(),
  })
  .superRefine((r, ctx) => {
    if (r.value && !schemas[r.kind].safeParse(r.value).success)
      ctx.addIssue({ code: 'custom', message: tr("备份记录内容无效") });
  });
export type LocalRecord = z.infer<typeof recordSchema>;
export const prefsSchema = z.object({
  defaultListName: z.string().trim().min(1).max(50).optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
  startPage: z.enum(['tasks', 'matrix', 'focus', 'countdown', 'stats']).optional(),
  taskStart: z.enum(['today', 'done', 'lists', 'trash']).optional(),
});
export const photoSchema = z.object({
  id: imageId,
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic']),
  base64: z.string().min(4),
});
export const timerFields = z.object({
  id: uuid,
  status: z.enum(['running', 'paused', 'ready']),
  mode: z.enum(['pomodoro', 'stopwatch', 'countdown']).optional(),
  cycle: z.object({
    work: z.number().int().min(1).max(120), short: z.number().int().min(1).max(60),
    long: z.number().int().min(1).max(60), rounds: z.number().int().min(1).max(12),
    round: z.number().int().min(1).max(12), rest: z.boolean(),
  }).optional(),
  elapsedMs: z.number().nonnegative().optional(),
  resumedAt: z.number().optional(),
  duration: z.number().int().nonnegative(),
  left: z.number().int().nonnegative(),
  end: z.number(),
  startedAt: z.string().datetime(),
  taskId: uuid.nullable(),
});
export function validTimer(timer: z.infer<typeof timerFields>) {
  if (timer.mode === 'stopwatch')
    return timer.duration === 0 && timer.resumedAt != null && timer.status !== 'ready' && !timer.cycle;
  if (!timer.duration || timer.left > timer.duration || (timer.elapsedMs ?? 0) > timer.duration * 1000) return false;
  if (timer.mode === 'pomodoro') return !!timer.cycle && timer.cycle.round <= timer.cycle.rounds;
  return !timer.cycle && timer.status !== 'ready';
}
export const timerSchema = timerFields.refine(validTimer);
export const backupSchema = z.object({
  format: z.literal('TickTock'),
  version: z.literal(1),
  exportedAt: date,
  profile: profileSchema,
  records: z.array(recordSchema),
  preferences: prefsSchema,
  timer: timerSchema.nullable().optional(),
  images: z.array(photoSchema),
});
export type Backup = z.infer<typeof backupSchema>;
export function displayName(seed: string) {
  const first = '晴青云月南秋星晨松晚远春初溪雪竹';
  const second = '岚竹舟川林禾枫泉海山桐野风露荷柳';
  return first[parseInt(seed[0], 16)] + second[parseInt(seed[1], 16)];
}
export function pictures(profile: Profile | null, records: LocalRecord[]) {
  const ids = new Set<string>();
  if (profile && imageId.safeParse(profile.avatar).success) ids.add(profile.avatar);
  for (const r of records)
    if (r.kind === 'tasks' && r.value)
      for (const id of taskSchema.parse(r.value).attachments) ids.add(id);
  return [...ids];
}
