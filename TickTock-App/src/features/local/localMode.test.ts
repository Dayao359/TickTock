import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { selectWorkspace } from './context';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  database,
  enterProfile,
  addLocalProfile,
  localProfileChoices,
  records,
  selection,
  renameProfile,
  setMode,
  savePreference,
  preferences,
} from './database';
import { localRequest } from './repository';
import { importBackup, exportBackup, pickBackup } from './backup';
import { backupSchema, type Backup, type Profile } from './model';
import { changeTimer, readTimer } from './timer';
import { syncLocal } from './sync';
import { scopedAccount, persistServer } from '@/shared/config/server';
import { apiClient } from '@/shared/api/client';
import { WORK_CALENDARS } from '@/shared/lib/workCalendar';

jest.mock('expo-crypto', () => ({
  randomUUID: () => jest.requireActual('crypto').randomUUID(),
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    jest.requireActual('crypto').createHash(algorithm).update(value).digest('hex'),
}));
jest.mock('./driver', () => ({ openDatabaseAsync: async () => mockDriver }));
jest.mock('./media', () => ({ savePhoto: jest.fn(), readPhoto: jest.fn() }));
jest.mock('@/shared/api/client', () => ({ apiClient: { get: jest.fn(), post: jest.fn(), put: jest.fn() } }));
jest.mock('expo-sharing', () => ({
  shareAsync: async (uri: string) => {
    mockSnapshot = mockFiles.get(uri)!;
  },
}));
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: async () => ({ assets: [{ uri: 'picked' }], canceled: false }),
}));
jest.mock('expo-file-system/legacy', () => ({
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: async () => ({ granted: true, directoryUri: 'external' }),
    createFileAsync: async () => 'external/backup.json',
    writeAsStringAsync: async (_uri: string, json: string) => {
      mockSnapshot = json;
    },
  },
}));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache', document: 'document' },
  File: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get name() {
      return this.uri.split('/').pop()!;
    }
    copy(destination: { uri: string }) {
      mockFiles.set(destination.uri, mockFiles.get(this.uri)!);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get size() {
      return mockFiles.get(this.uri)?.length ?? 0;
    }
    write(s: string) {
      mockFiles.set(this.uri, s);
    }
    text() {
      return Promise.resolve(mockFiles.get(this.uri));
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  },
}));
let mockSnapshot = '';
const mockFiles = new Map<string, string>();
const directory = mkdtempSync(join(tmpdir(), 'ticktock-test-')),
  filename = join(directory, 'local.sqlite');
let sqlite = new DatabaseSync(filename);
const params = (p: unknown[]) => p.flat() as (string | number | null)[];
const mockDriver = {
  execAsync: async (s: string) => sqlite.exec(s),
  getFirstAsync: async (s: string, ...p: unknown[]) => sqlite.prepare(s).get(...params(p)) ?? null,
  getAllAsync: async (s: string, ...p: unknown[]) => sqlite.prepare(s).all(...params(p)),
  runAsync: async (s: string, ...p: unknown[]) => sqlite.prepare(s).run(...params(p)),
  withExclusiveTransactionAsync: async (fn: (tx: unknown) => Promise<unknown>) => {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      await fn(mockDriver);
      sqlite.exec('COMMIT');
    } catch (e) {
      sqlite.exec('ROLLBACK');
      throw e;
    }
  },
};
afterAll(() => {
  sqlite.close();
  rmSync(directory, { recursive: true, force: true });
});
let profile: Profile;
beforeEach(async () => {
  await database();
  sqlite.exec(
    'DELETE FROM receipt; DELETE FROM record; DELETE FROM timer; DELETE FROM selection; DELETE FROM profile',
  );
  profile = await enterProfile();
});
const tasks = async () => records(await database(), profile.id, 'tasks');
const task = async (title: string) => {
  await localRequest(profile.id, 'POST', '/tasks', { title });
  return (await tasks())[0].id;
};
test('double entry, reopening the file and switching account modes keep the same identity and history', async () => {
  const [a, b] = await Promise.all([enterProfile(), enterProfile()]);
  expect(a).toEqual(b);
  expect(a.name).toMatch(/^[\u3400-\u9fff]+$/);
  expect(a.name).not.toContain('访客');
  expect(a.avatar).toMatch(/^tt-avatar:/);
  const id = await task('旅行清单');
  await renameProfile({ ...a, name: '小树' });
  await setMode('pending');
  sqlite.close();
  sqlite = new DatabaseSync(filename);
  expect((await selection())?.mode).toBe('pending');
  expect((await enterProfile()).id).toBe(a.id);
  expect((await selection())?.name).toBe('小树');
  expect((await tasks())[0].id).toBe(id);
});
test('backup round trip preserves IDs and preferences, a different identity stays separate, old backups cannot resurrect deletions', async () => {
  const id = await task('第一条');
  await savePreference(profile.id, 'theme', 'dark');
  await exportBackup(profile);
  mockFiles.set('picked', mockSnapshot);
  const snapshot = (await pickBackup())!;
  expect(snapshot.profile.id).toBe(profile.id);
  expect(snapshot.preferences.theme).toBe('dark');
  await localRequest(profile.id, 'DELETE', '/tasks/' + id);
  const result = await importBackup(snapshot);
  expect(result.added).toBe(0);
  expect(result.conflicts).toHaveLength(1);
  expect((await tasks())[0].value).toBeNull();
  const other = { ...snapshot, profile: { ...snapshot.profile, id: randomUUID() } };
  await importBackup(other);
  await importBackup(other);
  expect((await selection())?.id).toBe(profile.id);
  expect(await records(await database(), other.profile.id)).toHaveLength(1);
  expect((await preferences(other.profile.id)).theme).toBe('dark');
  expect(backupSchema.safeParse({ ...other, version: 2 }).success).toBe(false);
  await expect(
    importBackup({ ...snapshot, profile: { ...profile, avatar: 'tt-image:' + 'a'.repeat(64) } }),
  ).rejects.toThrow('附件');
});
test('an unreadable existing record never becomes an empty new identity', async () => {
  const id = await task('已有内容');
  await mockDriver.runAsync('UPDATE record SET value=? WHERE id=?', 'invalid', id);
  await expect(enterProfile()).rejects.toThrow('原档案已保留');
  expect((await selection())?.id).toBe(profile.id);
  expect((await mockDriver.getFirstAsync('SELECT value FROM record WHERE id=?', id))?.value).toBe(
    'invalid',
  );
});
test.each([
  ['android', 'ios'],
  ['ios', 'android'],
] as const)('a backup exported on %s restores on %s', async (source, destination) => {
  const previous = Platform.OS;
  try {
    Platform.OS = source;
    const id = await task('换机');
    await exportBackup(profile);
    mockFiles.set('picked', mockSnapshot);
    Platform.OS = destination;
    const backup = await pickBackup();
    if (!backup) throw Error('没有备份');
    sqlite.exec('DELETE FROM record; DELETE FROM selection; DELETE FROM profile');
    await importBackup(backup);
    const p = await enterProfile(backup.profile.id);
    expect(p).toEqual(profile);
    expect((await tasks())[0].id).toBe(id);
  } finally {
    Platform.OS = previous;
  }
});
test('failed import rolls back the new identity and preceding records', async () => {
  const id = await task('备份');
  const fresh = randomUUID();
  const b: Backup = {
    format: 'TickTock',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: { ...profile, id: fresh },
    records: [
      ...(await tasks()),
      { kind: 'focus-sessions', id: randomUUID(), revision: randomUUID(), value: { duration: -1 } },
    ],
    preferences: {},
    images: [],
  };
  await expect(importBackup(b)).rejects.toThrow();
  expect(await records(await database(), fresh)).toHaveLength(0);
  expect(await mockDriver.getFirstAsync('SELECT id FROM profile WHERE id=?', fresh)).toBeNull();
  expect((await tasks())[0].id).toBe(id);
});
test('local groups, repeat tasks, attachments, check-ins, countdown and stats share the stored records', async () => {
  await localRequest(profile.id, 'POST', '/groups', { label: '工作', color: '#336699' });
  const group = (await records(await database(), profile.id, 'groups'))[0];
  await localRequest(profile.id, 'POST', '/tasks', {
    title: '整理',
    groupId: group.id,
    date: '2026-12-08',
    repeat: 'DAILY',
    attachments: ['tt-image:' + 'a'.repeat(64)],
  });
  const id = (await tasks())[0].id;
  await localRequest(profile.id, 'PUT', '/tasks/' + id, { completed: true });
  await localRequest(profile.id, 'PUT', '/tasks/' + id, { completed: true });
  expect(await tasks()).toHaveLength(2);
  await localRequest(profile.id, 'DELETE', '/groups/' + group.id);
  expect((await tasks()).every((r) => r.value?.groupId === null)).toBe(true);
  await localRequest(profile.id, 'POST', '/habits', {
    name: '阅读',
    color: '#123456',
    icon: 'book-outline',
    countMode: 'total',
    dayMode: 'streak',
    targetCount: 3,
    targetDays: 1,
    timeZone: 'UTC',
    reward: '',
  });
  const h = (await records(await database(), profile.id, 'habits'))[0].id;
  for (let i = 0; i < 2; i++)
    await localRequest(profile.id, 'POST', '/habits/' + h + '/check-ins', {
      requestId: 'one-entry',
    });
  expect((await localRequest(profile.id, 'GET', '/habits/' + h)).data).toMatchObject({
    totalCount: 1,
  });
  await localRequest(profile.id, 'POST', '/countdown-events', {
    title: '假期',
    targetDate: '2027-01-01',
    color: '#abcdef',
  });
  expect((await localRequest(profile.id, 'GET', '/stats')).data).toMatchObject({
    totalTasks: 2,
    completedTasks: 1,
  });
});
describe('local workday schedules', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date('2026-02-13T02:00:00Z') });
  });
  afterEach(() => { jest.useRealTimers(); });

  const complete = async (id: string) => {
    await localRequest(profile.id, 'PUT', '/tasks/' + id, { completed: true });
    return (await tasks()).find(r => r.value?.sourceId === id);
  };

  test('ordinary overdue tasks stay completed and a fixed weekly task retains its original weekday', async () => {
    await localRequest(profile.id, 'POST', '/tasks', { title: '普通任务', date: '2026-01-05' });
    const ordinary = (await tasks())[0].id;
    expect(await complete(ordinary)).toBeUndefined();
    expect((await tasks())[0].value).toMatchObject({ completed: true, date: '2026-01-05' });
    await localRequest(profile.id, 'POST', '/tasks', {
      title: '固定每周一', date: '2026-01-05', repeat: 'WEEKLY', scheduleZone: 'Asia/Shanghai',
    });
    const monday = (await tasks())[0].id;
    expect((await complete(monday))?.value).toMatchObject({ completed: false, date: '2026-02-16' });
    expect(await tasks()).toHaveLength(3);
  });

  test('workdays retain the local clock, skip the break and never replay a missed advance reminder', async () => {
    await localRequest(profile.id, 'POST', '/tasks', {
      title: '日报', repeat: 'WEEKDAY', date: '2026-02-13', scheduleZone: 'Asia/Shanghai',
      reminder: '2026-02-12T01:00:00.000Z', legalWorkday: true,
    });
    const first = (await tasks())[0];
    const saturday = await complete(first.id);
    expect(saturday?.value).toMatchObject({
      date: '2026-02-14', legalWorkday: true, reminder: '2026-02-13T01:00:00.000Z', reminderFired: true,
    });
    await localRequest(profile.id, 'GET', '/tasks');
    expect(await records(await database(), profile.id, 'notifications')).toHaveLength(0);
    expect((await complete(saturday!.id))?.value).toMatchObject({
      date: '2026-02-24', reminder: '2026-02-23T01:00:00.000Z', reminderFired: false,
    });
    const regular = await task('周一到周五');
    await localRequest(profile.id, 'PUT', '/tasks/' + regular, { repeat: 'WEEKDAY', date: '2026-02-13' });
    expect((await complete(regular))?.value).toMatchObject({
      date: '2026-02-16', legalWorkday: false, restPolicy: 'none', repeatMonth: null,
    });
  });

  test('a weekly rule with a legacy zero mask keeps Monday after a Thursday shift', async () => {
    const first = await task('例会');
    await localRequest(profile.id, 'PUT', '/tasks/' + first, {
      date: '2026-09-28', repeat: 'WEEKLY', restPolicy: 'next',
    });
    const next = await complete(first);
    expect(next?.value).toMatchObject({ date: '2026-10-08', repeatDays: 2, restPolicy: 'next' });
    expect((await complete(next!.id))?.value).toMatchObject({ date: '2026-10-12', repeatDays: 2 });
    await complete(first);
    expect(await tasks()).toHaveLength(3);
  });

  test('a monthly rule keeps its nominal day after moving to a makeup Saturday', async () => {
    jest.setSystemTime(new Date('2026-01-16T09:00:00Z'));
    await localRequest(profile.id, 'POST', '/tasks', {
      title: '对账', date: '2026-01-16', repeat: 'MONTHLY', restPolicy: 'previous',
    });
    const next = await complete((await tasks())[0].id);
    expect(next?.value).toMatchObject({ date: '2026-02-14', repeatAnchor: 16, restPolicy: 'previous' });
    expect((await complete(next!.id))?.value).toMatchObject({ date: '2026-03-16', repeatAnchor: 16 });
  });

  test('a backup retains October even when a yearly task is brought forward into September', async () => {
    jest.setSystemTime(new Date('2024-10-01T09:00:00Z'));
    await localRequest(profile.id, 'POST', '/tasks', {
      title: '归档', date: '2024-10-01', repeat: 'YEARLY', restPolicy: 'previous',
    });
    const next = await complete((await tasks())[0].id);
    const rule = { repeatMonth: 10, repeatAnchor: 1, restPolicy: 'previous' };
    expect(next?.value).toMatchObject({ ...rule, date: '2025-09-30' });
    await exportBackup(profile);
    const snapshot = backupSchema.parse(JSON.parse(mockSnapshot));
    const other = { ...profile, id: randomUUID() };
    await importBackup({ ...snapshot, profile: other });
    profile = await enterProfile(other.id);
    expect((await complete(next!.id))?.value).toMatchObject({ ...rule, date: '2026-09-30' });
  });

  test('a weekend-only skip rule cannot create an invalid task outside published calendars', async () => {
    await localRequest(profile.id, 'POST', '/tasks', {
      title: '周末补班', date: '2090-01-01', repeat: 'WEEKLY', repeatDays: 65, restPolicy: 'skip',
    });
    expect(await complete((await tasks())[0].id)).toBeUndefined();
    expect((await tasks())[0].value?.completed).toBe(true);
  });

  test('unsupported servers cannot mark a schedule as synced, and a retry preserves its fields', async () => {
    await localRequest(profile.id, 'POST', '/tasks', {
      title: '日报', date: '2026-02-13', repeat: 'WEEKDAY', legalWorkday: true,
    });
    const post = jest.mocked(apiClient.post).mockReset().mockResolvedValue({ data: { status: 'saved' } });
    const upload = () => syncLocal(profile.id, 'a@test', 'account', async () => 'cloud',
      () => undefined, async () => 'cancel');
    jest.mocked(apiClient.get).mockResolvedValueOnce({});
    await expect(upload()).rejects.toThrow('账号服务暂不支持');
    expect(post).not.toHaveBeenCalled();
    jest.mocked(apiClient.get).mockResolvedValueOnce({ calendars: WORK_CALENDARS });
    expect(await upload()).toBe(1);
    expect(post).toHaveBeenCalledWith('/local-sync/record', expect.objectContaining({
      value: expect.objectContaining({ legalWorkday: true }),
    }));
    expect(await upload()).toBe(0);
  });
});
describe('local repeat completion and undo', () => {
  const completedAt = '2026-02-13T16:05:00.000Z'; // Feb 14 in Shanghai
  const create = async (extra = {}) => {
    await localRequest(profile.id, 'POST', '/tasks', {
      title: '更换滤芯', date: '2026-03-01', repeat: 'COMPLETION', scheduleZone: 'Asia/Shanghai', ...extra,
    });
    return (await tasks())[0].id;
  };
  const check = (id: string, instant = completedAt) =>
    localRequest(profile.id, 'PUT', '/tasks/' + id, { completed: true, completedAt: instant });
  const undo = (id: string) => localRequest(profile.id, 'PUT', '/tasks/' + id, { completed: false, completedAt: null });
  const childOf = async (id: string) => (await tasks()).find(r => r.value?.sourceId === id)!;
  const completeWithReceipt = async (id: string) => {
    const { data } = await check(id);
    const child = await childOf(id);
    const receipt = { id: child.id, createdAt: child.value?.createdAt };
    expect(child.value).toMatchObject({ repeatPristine: true, createdAt: expect.any(String) });
    expect(data).toMatchObject({ repeatCreated: receipt });
    return receipt;
  };
  const cancel = (id: string, controls: object) =>
    localRequest(profile.id, 'PUT', '/tasks/' + id, { completed: false, ...controls });

  test.each(['DAILY', 'WEEKLY', 'COMPLETION'])('%s reports only a newly created occurrence and undoes it once', async repeat => {
    const id = await create({ repeat });
    const undoRepeat = await completeWithReceipt(id);
    expect((await check(id)).data).not.toHaveProperty('repeatCreated');
    expect((await cancel(id, { undoRepeat })).data).toMatchObject({ completed: false, repeatUndo: 'removed' });
    const rows = await tasks();
    expect(rows.find(r => r.id === undoRepeat.id)?.value).toBeNull();
    const parent = rows.find(r => r.id === id)?.value;
    expect(parent).not.toHaveProperty('repeatCreated');
    expect(parent).not.toHaveProperty('undoRepeat');
    expect((await cancel(id, { undoRepeat })).data).toMatchObject({ repeatUndo: 'preserved' });
  });

  test.each(['MONTHLY', 'COMPLETION'])('%s manual uncheck keeps the occurrence through a later completion', async repeat => {
    const id = await create({ repeat });
    const undoRepeat = await completeWithReceipt(id);
    const original = await childOf(id);
    expect((await cancel(id, { keepNextOccurrence: true })).data).toMatchObject({ repeatUndo: 'preserved' });
    expect(await childOf(id)).toEqual(original);
    expect((await tasks()).find(r => r.id === id)?.value).not.toHaveProperty('keepNextOccurrence');
    expect((await check(id)).data).not.toHaveProperty('repeatCreated');
    expect((await cancel(id, { undoRepeat })).data).toMatchObject({ repeatUndo: 'preserved' });
    expect((await childOf(id)).id).toBe(undoRepeat.id);
  });

  test('legacy uncheck still keeps fixed schedules', async () => {
    const id = await create({ repeat: 'YEARLY' });
    const receipt = await completeWithReceipt(id);
    expect((await undo(id)).data).not.toHaveProperty('repeatUndo');
    expect((await childOf(id)).id).toBe(receipt.id);
  });

  test('a stale receipt cannot remove a recreated occurrence with the same ID in the same clock tick', async () => {
    jest.useFakeTimers({ now: new Date(completedAt) });
    try {
      const id = await create();
      const first = await completeWithReceipt(id);
      await cancel(id, { undoRepeat: first });
      const second = await completeWithReceipt(id);
      expect(second.id).toBe(first.id);
      expect(second.createdAt).not.toBe(first.createdAt);
      expect((await cancel(id, { undoRepeat: first })).data).toMatchObject({ repeatUndo: 'preserved' });
      expect((await childOf(id)).value?.createdAt).toBe(second.createdAt);
    } finally {
      jest.useRealTimers();
    }
  });

  test.each(['id', 'createdAt', 'missing', 'malformed', 'keep'])('an invalid or overridden %s receipt never falls back to legacy removal', async reason => {
    const id = await create();
    const receipt = await completeWithReceipt(id);
    const undoRepeat = reason === 'id' ? { ...receipt, id: randomUUID() }
      : reason === 'createdAt' ? { ...receipt, createdAt: '2000-01-01T00:00:00.000Z' }
      : reason === 'missing' ? { id: receipt.id } : reason === 'malformed' ? null : receipt;
    const controls = { undoRepeat, ...(reason === 'keep' && { keepNextOccurrence: true }) };
    expect((await cancel(id, controls)).data).toMatchObject({ repeatUndo: 'preserved' });
    expect((await childOf(id)).id).toBe(receipt.id);
  });

  test.each(['edited', 'finished', 'deleted', 'focused', 'timer', 'descendant', 'sibling'])(
    'an explicit undo preserves a fixed occurrence with a change or dependency (%s)', async action => {
      const id = await create({ repeat: 'DAILY' });
      const undoRepeat = await completeWithReceipt(id);
      const path = '/tasks/' + undoRepeat.id;
      if (action === 'edited') {
        await localRequest(profile.id, 'PUT', path, { title: '改名' });
        await localRequest(profile.id, 'PUT', path, { repeatPristine: true });
        expect((await childOf(id)).value?.repeatPristine).toBe(false);
      }
      if (action === 'finished') await check(undoRepeat.id);
      if (action === 'deleted') await localRequest(profile.id, 'PUT', path, { deleted: true });
      if (action === 'focused') await localRequest(profile.id, 'POST', '/focus-sessions', {
        taskId: undoRepeat.id, duration: 30, startedAt: completedAt, completed: true,
      });
      if (action === 'timer') await changeTimer(profile.id, 'start', 30, undoRepeat.id);
      if (action === 'descendant' || action === 'sibling') {
        const extra = await create({ sourceId: action === 'descendant' ? undoRepeat.id : id, repeatPristine: true });
        expect((await tasks()).find(r => r.id === extra)?.value?.repeatPristine).toBe(false);
      }
      const before = (await tasks()).filter(r => r.id !== id);
      expect((await cancel(id, { undoRepeat })).data).toMatchObject({ repeatUndo: 'preserved' });
      expect((await tasks()).filter(r => r.id !== id)).toEqual(before);
    },
  );

  test('a failed occurrence removal rolls back the parent uncheck', async () => {
    const id = await create({ repeat: 'WEEKLY' });
    const undoRepeat = await completeWithReceipt(id);
    const before = await tasks();
    sqlite.exec(`CREATE TEMP TRIGGER reject_removal BEFORE UPDATE ON record
      WHEN NEW.kind = 'tasks' AND NEW.value IS NULL BEGIN SELECT RAISE(ABORT, 'reject removal'); END`);
    try {
      await expect(cancel(id, { undoRepeat })).rejects.toThrow('reject removal');
      expect(await tasks()).toEqual(before);
    } finally {
      sqlite.exec('DROP TRIGGER reject_removal');
    }
  });

  test('an early, offline completion uses the tap in the schedule zone, not the due date or the sync day', async () => {
    const groupId = randomUUID();
    const inherited = {
      repeatInterval: 1, repeatUnit: 'day', restPolicy: 'next', groupId, tags: ['家务'],
      priority: 'HIGH', content: '查看指示灯', attachments: ['tt-image:' + 'd'.repeat(64)],
    };
    const id = await create({ ...inherited, reminder: '2026-02-28T01:00:00.000Z',
      subtasks: [{ id: 'part', title: '购买滤芯', completed: true }] });
    await Promise.all([check(id), check(id, '2026-03-02T11:30:00Z')]);
    const rows = await tasks();
    expect(rows).toHaveLength(2);
    expect(rows.find(r => r.id === id)?.value).toMatchObject({ completed: true, completedAt });
    expect((await childOf(id)).value).toMatchObject({
      ...inherited, date: '2026-02-24', completed: false, completedAt: null, repeatPristine: true,
      reminder: '2026-02-23T01:00:00.000Z', subtasks: [{ id: 'part', title: '购买滤芯', completed: false }],
    });
  });

  test('an overdue task and a task without a due date use seven days by default', async () => {
    for (const date of ['2026-01-01', '']) {
      const id = await create({ date });
      await check(id);
      expect((await childOf(id)).value).toMatchObject({ date: '2026-02-21', repeatUnit: 'day', repeatInterval: 7 });
    }
  });

  test('undo withdraws only an untouched occurrence, with a stable identity on recheck', async () => {
    const id = await create({ repeatInterval: 2, repeatUnit: 'week' });
    await check(id);
    const child = await childOf(id);
    expect((await undo(id)).data).toMatchObject({ completed: false, completedAt: null, repeatUndo: 'removed' });
    expect((await tasks()).find(r => r.id === child.id)?.value).toBeNull();
    const later = '2026-03-05T08:00:00.000Z';
    await check(id, later);
    expect(await childOf(id)).toMatchObject({ id: child.id, value: { date: '2026-03-19' } });
    expect(await tasks()).toHaveLength(2);
    await exportBackup(profile);
    const snapshot = backupSchema.parse(JSON.parse(mockSnapshot));
    const other = { ...profile, id: randomUUID() };
    await importBackup({ ...snapshot, profile: other });
    profile = await enterProfile(other.id);
    expect((await tasks()).find(r => r.id === id)?.value).toMatchObject({ completedAt: later });
    expect((await childOf(id)).value).toMatchObject({ repeatInterval: 2, repeatUnit: 'week', repeatPristine: true });
    expect((await undo(id)).data).toMatchObject({ repeatUndo: 'removed' });
  });

  test.each(['edited', 'finished', 'focused', 'timer'])('undo preserves a successor that was %s', async (action) => {
    const id = await create();
    await check(id);
    const child = await childOf(id);
    if (action === 'edited') await localRequest(profile.id, 'PUT', '/tasks/' + child.id, { title: '改名' });
    if (action === 'finished') await check(child.id);
    if (action === 'focused') await localRequest(profile.id, 'POST', '/focus-sessions', {
      taskId: child.id, duration: 30, startedAt: completedAt, completed: true,
    });
    if (action === 'timer') await changeTimer(profile.id, 'start', 30, child.id);
    expect((await undo(id)).data).toMatchObject({ repeatUndo: 'preserved' });
    await check(id, '2026-03-02T08:00:00Z');
    const related = (await tasks()).filter(r => r.value?.sourceId === id);
    expect(related.map(r => r.id)).toEqual([child.id]);
    if (action === 'edited') expect(related[0].value?.title).toBe('改名');
  });

  test('a missing next date carries an explicit status without creating a broken successor', async () => {
    const id = await create({ repeatUnit: 'week', repeatInterval: 1, restPolicy: 'skip' });
    expect((await check(id, '2090-01-07T08:00:00Z')).data).toMatchObject({ completed: true, repeatUnavailable: true });
    expect(await tasks()).toHaveLength(1);
  });

  test.each([['day', 366], ['week', 53], ['month', 25], ['year', 11]])('rejects out-of-range %s intervals', async (repeatUnit, repeatInterval) => {
    await expect(create({ repeatUnit, repeatInterval })).rejects.toThrow();
    expect(await tasks()).toHaveLength(0);
  });
});
test('countdown backup keeps lunar dates and an optional birth year, and switching to one-off clears it', async () => {
  const annual = { kind: 'birthday', lunar: true, year: null, month: 8, day: 15 };
  const { data } = await localRequest(profile.id, 'POST', '/countdown-events', {
    title: '生日', targetDate: '2026-09-25', color: '#dc506e', annual,
  });
  await exportBackup(profile);
  mockFiles.set('picked', mockSnapshot);
  const snapshot = (await pickBackup())!;
  const other = { ...snapshot, profile: { ...snapshot.profile, id: randomUUID() } };
  await importBackup(other);
  expect((await records(await database(), other.profile.id, 'countdown-events'))[0].value).toMatchObject({ annual });
  await localRequest(profile.id, 'PUT', '/countdown-events/' + (data as { id: string }).id, { annual: null });
  expect((await records(await database(), profile.id, 'countdown-events'))[0].value).toMatchObject({ annual: null });
});
test('task focus totals include earlier sessions and exclude other tasks', async () => {
  const first = await task('周报');
  const other = await task('读书');
  for (const [taskId, duration, completed] of [[first, 60, false], [other, 1500, true], [first, 300, true]] as const) {
    await localRequest(profile.id, 'POST', '/focus-sessions', {
      taskId, duration, completed, startedAt: '2025-12-10T12:00:00Z',
    });
  }
  expect((await localRequest(profile.id, 'GET', '/focus-sessions/summary?taskId=' + first)).data)
    .toEqual({ seconds: 360, sessions: 2 });
});

test('local stats bucket focus durations independently from task completions', async () => {
  const today = new Date();
  const day = (daysAgo: number) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() - daysAgo, 12);
  const dateKey = (d: Date) =>
    new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
  await localRequest(profile.id, 'POST', '/tasks', {
    title: 'Completed task',
    completed: true,
    date: dateKey(day(1)),
  });
  for (const [daysAgo, duration] of [[14, 75], [14, 105], [40, 120]]) {
    await localRequest(profile.id, 'POST', '/focus-sessions', {
      startedAt: day(daysAgo).toISOString(),
      duration,
      completed: true,
      taskId: null,
    });
  }

  expect((await localRequest(profile.id, 'GET', '/stats?days=30')).data).toMatchObject({
    totalFocusMinutes: 5,
    charts: {
      dailyCompletion: expect.arrayContaining([{ date: dateKey(day(1)), count: 1 }]),
      dailyFocus: Array.from({ length: 30 }, (_, i) => ({
        date: dateKey(day(29 - i)),
        seconds: i === 15 ? 180 : 0,
        minutes: i === 15 ? 3 : 0,
      })),
    },
  });
});
test('merging an old backup preserves a cancelled or active timer; a fresh profile restores it', async () => {
  const first = await changeTimer(profile.id, 'start', 1500, null);
  await exportBackup(profile);
  mockFiles.set('picked', mockSnapshot);
  const backup = (await pickBackup())!;
  await changeTimer(profile.id, 'stop', 1500, null);
  await importBackup(backup);
  expect(await readTimer(profile.id)).toBeNull();
  expect(await changeTimer(profile.id, 'finish', 1500, null)).toBeNull();
  expect(await records(await database(), profile.id, 'focus-sessions')).toEqual([]);
  const second = await changeTimer(profile.id, 'start', 60, null);
  await importBackup(backup);
  expect((await readTimer(profile.id))?.id).toBe(second?.id);
  sqlite.exec('DELETE FROM timer; DELETE FROM selection; DELETE FROM profile');
  await importBackup(backup);
  expect(await readTimer(profile.id)).toEqual(first);
});
test('ongoing weekly goals count once per local date and round-trip through portable backup', async () => {
  const goal = {
    name: '运动', icon: 'walk-outline', color: '#228855', countMode: 'weekly', dayMode: 'cumulative',
    targetCount: 1, targetDays: 0, reward: '', timeZone: 'Asia/Shanghai', requestId: 'weekly-goal',
  };
  await localRequest(profile.id, 'POST', '/habits', goal);
  const id = (await records(await database(), profile.id, 'habits'))[0].id;
  const path = '/habits/' + id + '/check-ins';
  await localRequest(profile.id, 'POST', path, { requestId: 'first-entry' });
  const second = await localRequest(profile.id, 'POST', path, { requestId: 'second-entry' });
  expect(second.data).toMatchObject({ totalCount: 1, todayCount: 1, qualifiedWeeks: 1, completedAt: null });
  await exportBackup(profile);
  const backup = backupSchema.parse(JSON.parse(mockSnapshot));
  expect(backup.records.find(r => r.kind === 'habits')?.value).toMatchObject({
    countMode: 'weekly', targetDays: 0, entries: [expect.objectContaining({ id: 'first-entry' })],
  });
  const restoredProfile = { ...backup.profile, id: randomUUID() };
  await importBackup({ ...backup, profile: restoredProfile });
  expect((await localRequest(restoredProfile.id, 'GET', '/habits/' + id)).data)
    .toMatchObject({ id, countMode: 'weekly', totalCount: 1, qualifiedWeeks: 1 });
  const earned = await localRequest(profile.id, 'PATCH', '/habits/' + id, { ...goal, targetDays: 1, reward: '休息' });
  expect(earned.data).toMatchObject({ completedAt: expect.any(String), qualifiedWeeks: 1 });
  const undone = await localRequest(profile.id, 'DELETE', path + '/first-entry');
  expect(undone.data).toMatchObject({ completedAt: null, qualifiedWeeks: 0 });
});

test('habit creation retry reuses the card across reopen, and a replay cannot undo deletion', async () => {
  const goal = {
    name: '阅读',
    icon: 'book-outline',
    color: '#112233',
    countMode: 'total',
    dayMode: 'cumulative',
    targetCount: 1,
    targetDays: 1,
    reward: '',
    timeZone: 'UTC',
    requestId: 'request-01',
  };
  const make = () => localRequest(profile.id, 'POST', '/habits', goal);
  const [a, b] = await Promise.all([make(), make()]);
  expect(b.data).toEqual(a.data);
  const id = (await records(await database(), profile.id, 'habits'))[0].id;
  sqlite.close();
  sqlite = new DatabaseSync(filename);
  expect((await make()).data).toMatchObject({ id });
  expect(await records(await database(), profile.id, 'habits')).toHaveLength(1);
  const checkIn = (requestId: string) =>
    localRequest(profile.id, 'POST', '/habits/' + id + '/check-ins', { requestId });
  await checkIn('entry-one');
  const claim = await localRequest(profile.id, 'POST', '/habits/' + id + '/claim');
  const undo = () => localRequest(profile.id, 'DELETE', '/habits/' + id + '/check-ins/entry-one');
  expect((await undo()).data).toMatchObject({ completedAt: null, eligible: false, totalCount: 0 });
  expect((await undo()).data).toMatchObject({ totalCount: 0 });
  const again = await checkIn('entry-two');
  expect(again.data).toMatchObject({
    totalCount: 1,
    eligible: true,
    claimedAt: (claim.data as { claimedAt: string }).claimedAt,
  });
  await localRequest(profile.id, 'PATCH', '/habits/' + id, { ...goal, targetCount: 3 });
  expect((await localRequest(profile.id, 'GET', '/habits/' + id)).data).toMatchObject({
    completedAt: expect.any(String),
  });
  // Simulate the inconsistent state saved by an older build after undoing one of several check-ins.
  sqlite
    .prepare(
      "UPDATE record SET value=json_remove(value, '$.keepCompletionAfterGoalEdit') WHERE profile=? AND kind='habits' AND id=?",
    )
    .run(profile.id, id);
  expect((await localRequest(profile.id, 'GET', '/habits/' + id)).data).toMatchObject({
    completedAt: null,
    totalCount: 1,
  });
  const post = jest.mocked(apiClient.post);
  post.mockReset();
  post.mockResolvedValue({ data: { status: 'saved' } });
  const stale = (await records(await database(), profile.id, 'habits'))[0];
  sqlite
    .prepare('INSERT INTO receipt VALUES(?,?,?,?,?)')
    .run(profile.id, scopedAccount('account'), 'habits', id, stale.revision);
  const upload = () =>
    syncLocal(
      profile.id,
      'a@test',
      'account',
      async () => 'cloud',
      () => undefined,
      async () => 'cancel',
    );
  expect(await upload()).toBe(1);
  expect(post).toHaveBeenCalledWith(
    '/local-sync/record',
    expect.objectContaining({
      id,
      previous: stale.revision,
      value: expect.objectContaining({ completedAt: null, claimedAt: expect.any(String) }),
    }),
  );
  expect(await upload()).toBe(0);
  expect((await checkIn('entry-three')).data).toMatchObject({ totalCount: 2 });
  await localRequest(profile.id, 'DELETE', '/habits/' + id);
  await expect(make()).rejects.toThrow('已删除');
});
test('timer resumes after reopening and completes atomically only once', async () => {
  const t = await changeTimer(profile.id, 'start', 60, null);
  sqlite.close();
  sqlite = new DatabaseSync(filename);
  expect((await readTimer(profile.id))?.id).toBe(t?.id);
  const spy = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 62000);
  try {
    await Promise.all([
      changeTimer(profile.id, 'finish', 60, null),
      changeTimer(profile.id, 'finish', 60, null),
    ]);
  } finally {
    spy.mockRestore();
  }
  expect(await readTimer(profile.id)).toBeNull();
  expect(await records(await database(), profile.id, 'focus-sessions')).toHaveLength(1);
});
test('creating a profile keeps the selection until login, and the startup preference restores the chosen profile', async () => {
  jest.mocked(SecureStore.getItemAsync).mockImplementation(async key => key === 'ticktock_privacy_accepted' ? 'true' : null);
  useAuthStore.setState({ privacyAccepted: true });
  const added = await addLocalProfile();
  expect(await localProfileChoices()).toMatchObject({ selectedId: profile.id, autoLocal: false });
  await useAuthStore.getState().enterLocal(added.id, true);
  selectWorkspace(null);
  useAuthStore.setState({ localId: null, user: null, loading: true, privacyAccepted: false });
  await useAuthStore.getState().verifySession();
  expect(useAuthStore.getState().user).toMatchObject({ id: added.id, avatar: added.avatar });
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  selectWorkspace(null);
});
test.each(['restore', 'ungroup'] as const)(
  'missing group allows pausing and resuming with %s',
  async (choice) => {
    const group = (
      await localRequest(profile.id, 'POST', '/groups', { label: '工作', color: '#123456' })
    ).data as { id: string };
    const post = jest.mocked(apiClient.post);
    post.mockReset();
    post.mockResolvedValue({ data: { status: 'saved' } });
    const expiry = {
      isAxiosError: true,
      response: { status: 409, data: { error: { code: 'SYNC_GROUP_MISSING' } } },
    };
    const upload = (select: () => Promise<'cancel' | 'restore' | 'ungroup'>) =>
      syncLocal(
        profile.id,
        'a@test',
        'account',
        async () => 'local',
        () => undefined,
        select,
      );
    await upload(async () => 'cancel');
    await localRequest(profile.id, 'POST', '/tasks', { title: '离线任务', groupId: group.id });
    await localRequest(profile.id, 'POST', '/countdown-events', {
      title: '出发',
      targetDate: '2027-01-01',
      color: '#fff',
    });
    post.mockRejectedValueOnce(expiry);
    await expect(upload(async () => 'cancel')).rejects.toThrow('暂停');
    const decide = jest.fn(async () => choice);
    post.mockRejectedValueOnce(expiry);
    expect(await upload(decide)).toBe(2);
    expect(decide).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'tasks' }),
      expect.objectContaining({ id: group.id }),
    );
    expect(post).toHaveBeenCalledWith(
      '/local-sync/record',
      expect.objectContaining({
        missingGroup:
          choice === 'restore'
            ? { choice, group: { label: '工作', color: '#123456' }, revision: expect.any(String) }
            : { choice },
      }),
    );
    expect(await upload(decide)).toBe(0);
    expect((await tasks())[0].value?.groupId).toBe(group.id);
  },
);
test('interrupted uploads resume per record and per account', async () => {
  await task('A');
  await task('B');
  const post = jest.mocked(apiClient.post);
  post.mockReset();
  post.mockResolvedValueOnce({ data: { status: 'saved' } }).mockRejectedValueOnce(Error('offline'));
  const upload = (account: string, accountId = account) =>
    syncLocal(
      profile.id,
      account,
      accountId,
      async () => 'cloud',
      () => undefined,
      async () => 'cancel',
    );
  await expect(upload('a@local.test')).rejects.toThrow('offline');
  post.mockResolvedValue({ data: { status: 'saved' } });
  expect(await upload('a@local.test')).toBe(1);
  expect(await upload('a@local.test')).toBe(0);
  expect(await upload('b@local.test')).toBe(2);
  expect(await upload('a@local.test', 'new-account-with-reused-email')).toBe(2);
  await persistServer('https://other.example.test');
  expect(await upload('a@local.test')).toBe(2);
  await persistServer(null);
  expect(await upload('a@local.test')).toBe(0);
});

test('persists the next pomodoro phase and counts only the work against its task', async () => {
  const taskId = await task('Read');
  const options = { mode: 'pomodoro' as const, work: 1, short: 1, long: 3, rounds: 2, countdown: 60 };
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
  try {
    await changeTimer(profile.id, 'start', 60, taskId, options);
    clock.mockReturnValue(now + 61000);
    await changeTimer(profile.id, 'finish', 60, taskId);
    const waiting = await readTimer(profile.id);
    expect(waiting).toMatchObject({ status: 'ready', cycle: { rest: true }, taskId });
    await changeTimer(profile.id, 'start', 60, taskId, options);
    clock.mockReturnValue(now + 130000);
    await changeTimer(profile.id, 'finish', 60, taskId);
    expect(await readTimer(profile.id)).toMatchObject({ status: 'ready', cycle: { rest: false, round: 2 } });
    expect((await localRequest(profile.id, 'GET', '/focus-sessions/summary?taskId=' + taskId)).data)
      .toEqual({ seconds: 60, sessions: 1 });
  } finally {
    clock.mockRestore();
  }
});
