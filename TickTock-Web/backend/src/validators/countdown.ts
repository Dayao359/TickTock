import { z } from 'zod';

const annual = z.object({
  kind: z.enum(['birthday', 'anniversary']),
  lunar: z.boolean(),
  year: z.number().int().min(1800).max(2200).nullable(),
  month: z.number().int().min(-12).max(12),
  day: z.number().int().min(1).max(31),
}).refine(d => (d.kind === 'birthday' || d.year !== null) &&
  (d.lunar ? d.month !== 0 && d.day <= 30 :
    d.month > 0 && d.day <= new Date(Date.UTC(d.year ?? 2000, d.month, 0)).getUTCDate()));

export const createCountdownSchema = z.object({
  title: z.string().min(1).max(200),
  targetDate: z.string().min(1),
  color: z.string().min(1).max(20),
  annual: annual.nullish(),
});

export const updateCountdownSchema = createCountdownSchema.partial();
