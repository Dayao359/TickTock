import { createTaskSchema, updateTaskSchema } from '../../src/validators/task';
import { createGroupSchema, updateGroupSchema } from '../../src/validators/group';
import { createFocusSessionSchema } from '../../src/validators/focusSession';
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

  it('accepts null taskId', () => {
    const result = createFocusSessionSchema.safeParse({
      taskId: null,
      startedAt: '2025-03-07T10:00:00Z',
      duration: 25,
      completed: false,
    });
    expect(result.success).toBe(true);
  });
});

describe('Countdown validators', () => {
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
