import { createTaskSchema, updateTaskSchema } from '../../src/validators/task';
import { createGroupSchema, updateGroupSchema } from '../../src/validators/group';
import { createFocusSessionSchema, saveFocusSessionSchema } from '../../src/validators/focusSession';
import { createCountdownSchema, updateCountdownSchema } from '../../src/validators/countdown';
import { createAnnouncementSchema, updateAnnouncementSchema } from '../../src/validators/announcement';
import { updateSettingsSchema } from '../../src/validators/settings';
import {
  createAdminSchema,
  updateAdminSchema,
  batchUserSchema,
  updateUserStatusSchema,
  resetUserPasswordSchema,
} from '../../src/validators/admin';

describe('Task validators', () => {
  it('accepts an exact next occurrence or an explicit keep only when undoing a completion', () => {
    const undoRepeat = { id: 'repeat_child', createdAt: '2026-12-27T09:12:13.105Z' };
    const undo = { completed: false, undoRepeat };
    const keep = { completed: false, keepNextOccurrence: true };
    expect(updateTaskSchema.parse(undo)).toEqual(undo);
    expect(updateTaskSchema.parse(keep)).toEqual(keep);
    for (const invalid of [
      { ...undo, ...keep }, { undoRepeat }, { ...undo, completed: true }, { ...keep, deleted: true },
      { ...keep, keepNextOccurrence: false }, { ...undo, undoRepeat: null },
      { ...undo, undoRepeat: { ...undoRepeat, id: '' } }, { ...undo, undoRepeat: { id: 'repeat_child' } },
      { ...undo, undoRepeat: { ...undoRepeat, createdAt: '2026-12-27' } },
      { ...undo, undoRepeat: { ...undoRepeat, userId: 'other' } },
    ]) expect(updateTaskSchema.safeParse(invalid).success).toBe(false);
  });

  it('validates completion timestamps and unit-specific intervals on both task endpoints', () => {
    for (const [repeatUnit, limit] of Object.entries({ day: 365, week: 52, month: 24, year: 10 })) {
      const data = { title: '清洗滤网', repeat: 'COMPLETION', repeatUnit };
      for (const schema of [createTaskSchema, updateTaskSchema]) {
        expect(schema.parse({ ...data, repeatInterval: limit })).toMatchObject({ ...data, repeatInterval: limit });
        for (const repeatInterval of [limit + 1, 0, 1.5, '1']) {
          expect(schema.safeParse({ ...data, repeatInterval }).success).toBe(false);
        }
      }
    }
    expect(updateTaskSchema.safeParse({ repeatUnit: 'minute' }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ completed: true, completedAt: '2026-12-21' }).success).toBe(false);
    expect(updateTaskSchema.safeParse({ completed: false, completedAt: null }).success).toBe(true);
    const instant = '2026-12-22T18:53:00.000Z';
    expect(updateTaskSchema.safeParse({ completed: false, completedAt: instant }).success).toBe(false);
    expect(updateTaskSchema.parse({ completed: true, completedAt: instant })).toEqual({ completed: true, completedAt: instant });
  });

  it('accepts schedule fields on create and update without resetting omitted preferences', () => {
    for (const restPolicy of ['none', 'previous', 'next', 'skip']) {
      const schedule = { restPolicy, legalWorkday: true, repeatMonth: 12 };
      expect(createTaskSchema.parse({ title: '月报', ...schedule })).toMatchObject(schedule);
      expect(updateTaskSchema.parse(schedule)).toEqual(schedule);
    }
    expect(updateTaskSchema.parse({ completed: true })).toEqual({ completed: true });
    expect(updateTaskSchema.parse({ repeatMonth: null })).toEqual({ repeatMonth: null });
    for (const invalid of [{ restPolicy: 'forward' }, { legalWorkday: 'true' },
      { repeatMonth: 0 }, { repeatMonth: 13 }, { repeatMonth: 1.5 }]) {
      expect(createTaskSchema.safeParse({ title: '月报', ...invalid }).success).toBe(false);
      expect(updateTaskSchema.safeParse(invalid).success).toBe(false);
    }
  });

  describe('createTaskSchema', () => {
    it('accepts valid task', () => {
      const result = createTaskSchema.safeParse({ title: '买牛奶' });
      expect(result.success).toBe(true);
    });

    it('rejects empty title', () => {
      const result = createTaskSchema.safeParse({ title: '' });
      expect(result.success).toBe(false);
    });

    it('rejects title over 200 chars', () => {
      const result = createTaskSchema.safeParse({ title: 'a'.repeat(201) });
      expect(result.success).toBe(false);
    });

    it('accepts valid date format', () => {
      const result = createTaskSchema.safeParse({ title: 'test', date: '2025-03-07' });
      expect(result.success).toBe(true);
    });

    it('rejects invalid date format', () => {
      const result = createTaskSchema.safeParse({ title: 'test', date: 'March 7' });
      expect(result.success).toBe(false);
    });

    it('accepts valid priority', () => {
      const result = createTaskSchema.safeParse({ title: 'test', priority: 'HIGH' });
      expect(result.success).toBe(true);
    });

    it('rejects invalid priority', () => {
      const result = createTaskSchema.safeParse({ title: 'test', priority: 'URGENT' });
      expect(result.success).toBe(false);
    });

    it('accepts valid repeat values', () => {
      for (const repeat of ['NONE', 'DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY']) {
        expect(createTaskSchema.safeParse({ title: 'test', repeat }).success).toBe(true);
      }
    });

    it('accepts tags array', () => {
      const result = createTaskSchema.safeParse({ title: 'test', tags: ['work', 'urgent'] });
      expect(result.success).toBe(true);
    });

    it('accepts null optional fields', () => {
      const result = createTaskSchema.safeParse({ title: 'test', content: null, date: null, tags: null });
      expect(result.success).toBe(true);
    });
  });

  describe('updateTaskSchema', () => {
    it('accepts partial update', () => {
      const result = updateTaskSchema.safeParse({ completed: true });
      expect(result.success).toBe(true);
    });

    it('accepts empty object', () => {
      const result = updateTaskSchema.safeParse({});
      expect(result.success).toBe(true);
    });

    it('accepts boolean fields', () => {
      const result = updateTaskSchema.safeParse({ pinned: true, deleted: false, reminderFired: true });
      expect(result.success).toBe(true);
    });
  });
});

describe('Group validators', () => {
  it('accepts valid group', () => {
    expect(createGroupSchema.safeParse({ label: '工作', color: '#ff0000' }).success).toBe(true);
  });

  it('rejects empty label', () => {
    expect(createGroupSchema.safeParse({ label: '', color: '#ff0000' }).success).toBe(false);
  });

  it('rejects label over 50 chars', () => {
    expect(createGroupSchema.safeParse({ label: 'a'.repeat(51), color: '#ff0000' }).success).toBe(false);
  });

  it('allows partial update', () => {
    expect(updateGroupSchema.safeParse({ color: 'blue' }).success).toBe(true);
  });
});

describe('FocusSession validators', () => {
  it('accepts valid session', () => {
    const result = createFocusSessionSchema.safeParse({
      startedAt: '2025-03-07T10:00:00Z',
      duration: 25,
      completed: true,
    });
    expect(result.success).toBe(true);
  });

  it('rejects zero duration', () => {
    const result = createFocusSessionSchema.safeParse({
      startedAt: '2025-03-07T10:00:00Z',
      duration: 0,
      completed: true,
    });
    expect(result.success).toBe(false);
  });

  it('allows short completed countdowns but rejects partial minutes and breaks', () => {
    const record = { startedAt: '2025-03-07T10:00:00Z', duration: 59, completed: false };
    expect(createFocusSessionSchema.safeParse(record).success).toBe(false);
    expect(createFocusSessionSchema.safeParse({ ...record, completed: true }).success).toBe(true);
    expect(createFocusSessionSchema.safeParse({ ...record, completed: true, type: 'break' }).success).toBe(false);
  });

  it('applies the same focus rules to account uploads and accepts long stopwatch sessions', () => {
    const upload = { accountId: 'account', startedAt: '2025-03-07T10:00:00Z', duration: 59, completed: false };
    expect(saveFocusSessionSchema.safeParse(upload).success).toBe(false);
    expect(saveFocusSessionSchema.safeParse({ ...upload, duration: 60 }).success).toBe(true);
    expect(saveFocusSessionSchema.safeParse({ ...upload, completed: true }).success).toBe(true);
    expect(saveFocusSessionSchema.safeParse({ ...upload, completed: true, type: 'break' }).success).toBe(false);
    expect(saveFocusSessionSchema.safeParse({ ...upload, completed: true, accountId: '' }).success).toBe(false);
    const longSession = { ...upload, completed: true, duration: 90_001 };
    expect(saveFocusSessionSchema.safeParse(longSession).success).toBe(true);
    expect(createFocusSessionSchema.safeParse(longSession).success).toBe(true);
  });

  it('accepts null taskId', () => {
    const result = createFocusSessionSchema.safeParse({
      taskId: null,
      startedAt: '2025-03-07T10:00:00Z',
      duration: 60,
      completed: false,
    });
    expect(result.success).toBe(true);
  });
});

describe('Countdown validators', () => {
  it('preserves annual rules and allows explicit clearing while rejecting invalid calendar fields', () => {
    const annual = { kind: 'birthday', lunar: true, year: null, month: -6, day: 15 };
    expect(updateCountdownSchema.parse({ annual })).toEqual({ annual });
    expect(updateCountdownSchema.parse({ annual: null })).toEqual({ annual: null });
    expect(updateCountdownSchema.safeParse({ annual: { ...annual, kind: 'anniversary' } }).success).toBe(false);
    expect(updateCountdownSchema.safeParse({ annual: { ...annual, month: 0 } }).success).toBe(false);
    expect(updateCountdownSchema.safeParse({ annual: { ...annual, lunar: false, month: 2, day: 30 } }).success).toBe(false);
  });
  it('accepts valid countdown', () => {
    const result = createCountdownSchema.safeParse({
      title: '考试倒计时',
      targetDate: '2025-06-01',
      color: '#5B5FEF',
    });
    expect(result.success).toBe(true);
  });

  it('rejects missing title', () => {
    expect(createCountdownSchema.safeParse({ targetDate: '2025-06-01', color: '#fff' }).success).toBe(false);
  });

  it('allows partial update', () => {
    expect(updateCountdownSchema.safeParse({ title: '新标题' }).success).toBe(true);
  });
});

describe('Announcement validators', () => {
  it('accepts valid announcement', () => {
    const result = createAnnouncementSchema.safeParse({
      title: '系统维护通知',
      content: '将于今晚进行维护',
    });
    expect(result.success).toBe(true);
  });

  it('rejects empty content', () => {
    expect(createAnnouncementSchema.safeParse({ title: 'test', content: '' }).success).toBe(false);
  });

  it('accepts targetUserIds', () => {
    const result = createAnnouncementSchema.safeParse({
      title: 'test',
      content: 'body',
      targetUserIds: ['user1', 'user2'],
    });
    expect(result.success).toBe(true);
  });

  it('allows partial update', () => {
    expect(updateAnnouncementSchema.safeParse({ title: '更新标题' }).success).toBe(true);
  });
});

describe('Admin validators', () => {
  it('accepts valid admin', () => {
    const result = createAdminSchema.safeParse({
      email: 'admin@example.test',
      name: 'Admin',
    });
    expect(result.success).toBe(true);
  });

  it('rejects invalid email', () => {
    expect(createAdminSchema.safeParse({ email: 'notanemail', name: 'Admin' }).success).toBe(false);
  });

  it('accepts update with role', () => {
    expect(updateAdminSchema.safeParse({ role: 'SUPER' }).success).toBe(true);
  });

  it('rejects invalid role', () => {
    expect(updateAdminSchema.safeParse({ role: 'ADMIN' }).success).toBe(false);
  });
});

describe('batchUserSchema', () => {
  it('accepts valid batch action', () => {
    const result = batchUserSchema.safeParse({ ids: ['id1', 'id2'], action: 'enable' });
    expect(result.success).toBe(true);
  });

  it('rejects empty ids array', () => {
    expect(batchUserSchema.safeParse({ ids: [], action: 'delete' }).success).toBe(false);
  });

  it('rejects invalid action', () => {
    expect(batchUserSchema.safeParse({ ids: ['id1'], action: 'ban' }).success).toBe(false);
  });
});

describe('updateUserStatusSchema', () => {
  it('accepts and transforms status', () => {
    const result = updateUserStatusSchema.safeParse({ status: 'active' });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.status).toBe('ACTIVE');
    }
  });

  it('rejects invalid status', () => {
    expect(updateUserStatusSchema.safeParse({ status: 'banned' }).success).toBe(false);
  });
});

describe('resetUserPasswordSchema', () => {
  it.each(['a'.repeat(16), '界'.repeat(24)])('accepts valid reset length', (newPassword) => {
    expect(resetUserPasswordSchema.safeParse({ newPassword }).success).toBe(true);
  });

  it.each(['', '123456', 'a'.repeat(15), ' '.repeat(16), '界'.repeat(25), 'b'.repeat(16) + '\n'])('rejects unsafe reset values', (newPassword) => {
    expect(resetUserPasswordSchema.safeParse({ newPassword }).success).toBe(false);
  });
});

describe('Settings validators', () => {
  it('accepts valid settings', () => {
    const result = updateSettingsSchema.safeParse({
      focusWorkDuration: 25,
      focusShortBreak: 5,
      trashAutoClearDays: 30,
    });
    expect(result.success).toBe(true);
  });

  it('rejects zero duration', () => {
    expect(updateSettingsSchema.safeParse({ focusWorkDuration: 0 }).success).toBe(false);
  });

  it('accepts empty object', () => {
    expect(updateSettingsSchema.safeParse({}).success).toBe(true);
  });
});
