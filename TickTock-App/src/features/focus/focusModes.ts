export const modes = ['pomodoro', 'stopwatch', 'countdown'] as const;
export type Mode = typeof modes[number];
export const labels = { pomodoro: '番茄钟', stopwatch: '正计时', countdown: '倒计时' };
export const defaults = { mode: 'pomodoro' as Mode, work: 25, short: 5, long: 15, rounds: 4, countdown: 2700 };
export type Preferences = typeof defaults;
export const limits = { work: 120, short: 60, long: 60, rounds: 12, countdown: 18000 };
export const fields = ['work', 'short', 'long', 'rounds'] as const;
export const fieldNames = { work: '专注时长（分钟）', short: '短休息（分钟）', long: '长休息（分钟）', rounds: '每几轮长休息' };

export function preferences(raw?: string | null): Preferences {
  const result = { ...defaults };
  try {
    const parsed = JSON.parse(raw || '{}');
    if (modes.includes(parsed?.mode)) result.mode = parsed.mode;
    for (const key of [...fields, 'countdown'] as const) {
      const value = parsed?.[key];
      if (Number.isInteger(value) && value > 0 && value <= limits[key]) result[key] = value;
    }
  } catch { /* Old or malformed settings use safe defaults. */ }
  return result;
}
