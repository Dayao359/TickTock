import type { Prisma } from '@prisma/client';
import express, { type Request, type Response, type NextFunction } from 'express';
import request from 'supertest';
import tasksRouter from '../../src/routes/user/tasks';
import type { RepeatReceipt } from '../../src/validators/task';
import { TaskService } from '../../src/services/taskService';
import { generateRepeatTasks } from '../../src/utils/repeatTasks';

// Simulate one account, including source links and the optimistic guard on undo.
type Row = Prisma.TaskCreateManyInput & { id: string };
const rows = new Map<string, Row>();
const focused = new Set<string>();
const matches = (row: Row, where: Partial<Row>) =>
  Object.entries(where).every(([key, value]) => value === undefined || row[key as keyof Row] === value);
const mockDb = {
  task: {
    findFirst: async ({ where }: { where: Partial<Row> }) => [...rows.values()].find(row => matches(row, where)) ?? null,
    findMany: async ({ where }: { where: { userId: string; id?: string; sourceId?: string | { in: string[] }; completed?: boolean } }) =>
      [...rows.values()].filter(row => {
        if (where.userId !== row.userId) return false;
        if (typeof where.sourceId === 'string') return row.sourceId === where.sourceId;
        if (where.sourceId) return row.sourceId && where.sourceId.in.includes(row.sourceId);
        return where.completed === undefined || ((!where.id || row.id === where.id) && row.completed && !row.deleted && row.repeat !== 'NONE');
      }),
    updateMany: async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
      for (const [id, row] of rows) if (matches(row, where)) rows.set(id, { ...row, ...data });
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
      const changed = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
      const row = { ...rows.get(where.id)!, ...changed };
      rows.set(row.id, row);
      return row;
    },
    createMany: async ({ data }: { data: Row }) => {
      if (rows.has(data.id)) return { count: 0 };
      rows.set(data.id, data);
      return { count: 1 };
    },
    deleteMany: async ({ where }: { where: Row }) => {
      const row = rows.get(where.id);
      return { count: row && matches(row, where) && rows.delete(row.id) ? 1 : 0 };
    },
  },
  focusSession: { findFirst: async ({ where }: { where: { taskId: string } }) => focused.has(where.taskId) ? {} : null },
  $transaction: async (run: (db: unknown) => Promise<unknown>) => run(mockDb),
};
vi.mock('../../src/prisma', () => ({ get prisma() { return mockDb; } }));
vi.mock('../../src/middleware/userAuth', () => ({
  userAuth: (req: Request, _res: Response, next: NextFunction) => { Object.assign(req, { user: { id: 'me' } }); next(); },
}));

const task: Row = {
  id: 'source', userId: 'me', title: '换滤芯', date: '2026-01-20', groupId: 'home', priority: 'HIGH',
  pinned: true, repeat: 'COMPLETION', repeatUnit: 'month', repeatInterval: 1, scheduleZone: 'Asia/Shanghai',
  completed: false, completedAt: null, reminder: '2026-01-19T01:30:00.000Z',
  tags: '["设备"]', attachments: '["photo"]', content: '说明', subtasks: '[{"title":"清洗","completed":true}]',
};
const update = (data: Partial<Row> & { undoRepeat?: RepeatReceipt; keepNextOccurrence?: true }, id = task.id) =>
  TaskService.updateTask(task.userId, id, data);
const complete = (completedAt = '2026-01-30T16:30:00.000Z') => update({ completed: true, completedAt });
const undo = () => update({ completed: false, completedAt: null });
const next = () => [...rows.values()].find(t => t.sourceId === task.id);
const receipt = (): RepeatReceipt => {
  const child = next()!;
  return { id: child.id, createdAt: (child.createdAt as Date).toISOString() };
};
beforeEach(() => {
  vi.useFakeTimers().setSystemTime(new Date('2026-01-31T01:00:00.000Z'));
  rows.clear();
  focused.clear();
  rows.set(task.id, { ...task });
});
afterEach(() => { vi.useRealTimers(); });

test('uses the actual local completion day, carries data and relative reminder, resets progress, and retries safely', async () => {
  await complete();
  const original = rows.get(task.id);
  const child = next();
  expect(original?.completedAt).toEqual(new Date('2026-01-30T16:30:00Z'));
  expect(child).toMatchObject({
    date: '2026-02-28', sourceId: task.id, repeat: 'COMPLETION', repeatUnit: 'month', repeatInterval: 1,
    completed: false, completedAt: null, repeatPristine: true, reminder: '2026-02-27T01:30:00.000Z',
    reminderFired: false, groupId: 'home', priority: 'HIGH', pinned: true, title: task.title, content: task.content,
    tags: task.tags, attachments: task.attachments, subtasks: '[{"title":"清洗","completed":false}]',
  });
  await complete('2026-03-10T08:00:00.000Z');
  expect(rows.get(task.id)?.completedAt).toEqual(original?.completedAt);
  expect(next()).toEqual(child);
  expect(rows.size).toBe(2);
});

test('undo removes an untouched occurrence and re-completion starts from the new day', async () => {
  await complete();
  const childId = next()?.id;
  expect(await undo()).toMatchObject({ completed: false, completedAt: null, repeatUndo: 'removed' });
  expect(rows.size).toBe(1);
  await complete('2026-02-05T10:00:00Z');
  expect(next()).toMatchObject({ id: childId, date: '2026-03-05' });
  expect(rows.size).toBe(2);
});

test('finishing early can put the adjusted next task before the original deadline', async () => {
  rows.set(task.id, {
    ...task, date: '2026-11-30', repeatUnit: 'day', repeatInterval: 7, restPolicy: 'next',
    reminder: '2026-11-29T01:30:00Z',
  });
  await complete('2026-09-24T03:00:00Z');
  expect(next()).toMatchObject({ date: '2026-10-08', reminder: '2026-10-07T01:30:00.000Z' });
});

test.each(['edit', 'completed', 'focus', 'deleted'])('undo preserves a child after %s and re-completion cannot duplicate it', async action => {
  await complete();
  const id = next()!.id;
  if (action === 'edit') await update({ title: '不要删除' }, id);
  if (action === 'completed') await update({ completed: true, completedAt: '2026-02-20T03:00:00Z' }, id);
  if (action === 'focus') focused.add(id);
  if (action === 'deleted') await update({ deleted: true }, id);
  const preserved = next();
  expect(await undo()).toMatchObject({ repeatUndo: 'preserved' });
  await complete('2026-03-05T10:00:00Z');
  expect([...rows.values()].filter(t => t.sourceId === task.id)).toEqual([{ ...preserved, repeatPristine: false }]);
});

test('deleting completed history does not revoke the current task', async () => {
  await complete();
  const child = next();
  await update({ deleted: true, completed: false });
  expect(next()).toEqual(child);
});

test('late recovery never uses fetch day, and an undated task can complete early', async () => {
  rows.set(task.id, { ...task, date: null, repeatUnit: 'day', repeatInterval: 7, reminder: null });
  await complete();
  expect(next()?.date).toBe('2026-02-07');
  rows.delete(next()!.id);
  vi.setSystemTime(new Date('2026-08-09T01:00:00.000Z'));
  await generateRepeatTasks('me');
  expect(next()?.date).toBe('2026-02-07');
  rows.delete(next()!.id);
  rows.set(task.id, { ...task, completed: true, completedAt: null });
  await generateRepeatTasks('me');
  expect(next()).toBeUndefined();
});

test('a list between offline uploads does not race the phone, and an online completion reserves its child id', async () => {
  rows.set(task.id, { ...task, repeatChildId: 'local_child', completed: true, completedAt: new Date() });
  await generateRepeatTasks('me');
  expect(next()).toBeUndefined();
  await complete();
  expect(next()?.id).toBe('local_child');
});

test.each(['COMPLETION', 'DAILY'] as const)('a list racing an undo cannot recreate a stale %s task', async repeat => {
  rows.set(task.id, { ...task, repeat, completed: true, completedAt: new Date() });
  const recovery = vi.spyOn(mockDb, '$transaction').mockImplementationOnce(async run => {
    rows.set(task.id, { ...task, completed: false, completedAt: null });
    return run(mockDb);
  });
  try {
    await generateRepeatTasks('me');
    expect(recovery).toHaveBeenCalledTimes(1);
    expect(next()).toBeUndefined();
  } finally {
    recovery.mockRestore();
  }
});

test('an unavailable weekend recurrence provides feedback without creating an invalid task', async () => {
  rows.set(task.id, { ...task, repeatUnit: 'day', repeatInterval: 7, restPolicy: 'skip' });
  expect(await complete('2028-01-01T03:00:00Z')).toMatchObject({ completed: true, repeatUnavailable: true });
  expect(next()).toBeUndefined();
});

test('partial schedule edits cannot exceed the stored unit limit', async () => {
  await expect(update({ repeatInterval: 25 })).rejects.toMatchObject({ statusCode: 400 });
});

test('PUT returns the persisted receipt only to the creator and validates it before undo', async () => {
  vi.useRealTimers();
  rows.set(task.id, { ...task, repeat: 'DAILY' });
  const app = express().use(express.json()).use('/tasks', tasksRouter);
  const put = (body: object) => request(app).put('/tasks/source').send(body);
  const { body } = await put({ completed: true }).expect(200);
  const undoRepeat = receipt();
  expect(body.data.repeatCreated).toEqual(undoRepeat);
  expect((await put({ completed: true }).expect(200)).body.data).not.toHaveProperty('repeatCreated');
  await put({ completed: false, undoRepeat, keepNextOccurrence: true }).expect(400);
  expect(next()?.repeatPristine).toBe(true);
  const undone = await put({ completed: false, undoRepeat }).expect(200);
  expect(undone.body.data).toMatchObject({ completed: false, repeatUndo: 'removed' });
  expect(rows.size).toBe(1);
});

test.each(['DAILY', 'WEEKDAY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'COMPLETION'] as const)(
  'only an untouched %s occurrence created by this completion can be undone', async repeat => {
    rows.set(task.id, { ...task, repeat });
    const created = await complete();
    const undoRepeat = receipt();
    expect(created).toMatchObject({ repeatCreated: undoRepeat });
    expect(await update({ completed: false, undoRepeat })).toMatchObject({ repeatUndo: 'removed' });
    expect(next()).toBeUndefined();
    await complete();
    const recreated = receipt();
    expect(recreated.id).toBe(undoRepeat.id);
    expect(recreated.createdAt).not.toBe(undoRepeat.createdAt);
    expect(await update({ completed: false, undoRepeat })).toMatchObject({ repeatUndo: 'preserved' });
    expect(receipt()).toEqual(recreated);
  },
);

test.each(['DAILY', 'COMPLETION'] as const)('keeping a %s child and rechecking invalidates the old receipt', async repeat => {
  rows.set(task.id, { ...task, repeat });
  await complete();
  const undoRepeat = receipt();
  expect(await update({ completed: false, keepNextOccurrence: true })).toMatchObject({ repeatUndo: 'preserved' });
  expect(receipt()).toEqual(undoRepeat);
  expect(await complete()).not.toHaveProperty('repeatCreated');
  expect(await update({ completed: false, undoRepeat })).toMatchObject({ repeatUndo: 'preserved' });
  expect(receipt()).toEqual(undoRepeat);
});

test('legacy cancellation leaves a fixed recurrence in place', async () => {
  rows.set(task.id, { ...task, repeat: 'DAILY' });
  await complete();
  const child = next();
  expect(await undo()).not.toHaveProperty('repeatUndo');
  expect(next()).toEqual(child);
});

test.each(['wrong id', 'wrong precision', 'account', 'source', 'ambiguous', 'schedule', 'edit', 'reorder', 'focus', 'completed',
  'deleted', 'descendant', 'already undone', 'missing'])('explicit undo preserves the next task after %s', async action => {
  rows.set(task.id, { ...task, repeat: 'DAILY' });
  await complete();
  const undoRepeat = receipt();
  const child = next()!;
  if (action === 'wrong id') undoRepeat.id = 'unrelated';
  if (action === 'wrong precision') undoRepeat.createdAt = undoRepeat.createdAt.replace('Z', '9Z');
  if (action === 'account') rows.set(child.id, { ...child, userId: 'other' });
  if (action === 'source') rows.set(child.id, { ...child, sourceId: 'other' });
  if (action === 'ambiguous') rows.set('second', { ...child, id: 'second' });
  if (action === 'schedule') rows.set(child.id, { ...child, repeat: 'MONTHLY' });
  if (action === 'edit') await update({ title: '已修改' }, child.id);
  if (action === 'reorder') await TaskService.reorder('me', [child.id]);
  if (action === 'focus') focused.add(child.id);
  if (action === 'completed') rows.set(child.id, { ...child, completed: true });
  if (action === 'deleted') rows.set(child.id, { ...child, deleted: true });
  if (action === 'descendant') rows.set('third', { ...child, id: 'third', sourceId: child.id });
  if (action === 'already undone') rows.set(task.id, { ...task, repeat: 'DAILY' });
  if (action === 'missing') rows.delete(child.id);
  const before = [...rows.values()].filter(t => t.id !== task.id);
  expect(await update({ completed: false, undoRepeat })).toMatchObject({ completed: false, repeatUndo: 'preserved' });
  expect([...rows.values()].filter(t => t.id !== task.id)).toEqual(before);
});

test('a concurrent edit that fails the final conditional delete is reported as preserved', async () => {
  await complete();
  const undoRepeat = receipt();
  const remove = vi.spyOn(mockDb.task, 'deleteMany').mockResolvedValueOnce({ count: 0 });
  try {
    expect(await update({ completed: false, undoRepeat })).toMatchObject({ repeatUndo: 'preserved' });
    expect(remove).toHaveBeenCalledWith({ where: expect.objectContaining({
      id: undoRepeat.id, sourceId: task.id, userId: task.userId, createdAt: new Date(undoRepeat.createdAt),
      completed: false, deleted: false, repeatPristine: true,
    }) });
    expect(receipt()).toEqual(undoRepeat);
  } finally { remove.mockRestore(); }
});

test('explicit keep has no next-occurrence feedback when none exists', async () => {
  rows.set(task.id, { ...task, completed: true });
  const result = await update({ completed: false, keepNextOccurrence: true });
  expect(result).toMatchObject({ completed: false, completedAt: null });
  expect(result).not.toHaveProperty('repeatUndo');
});

test('a skipped duplicate cannot grant a receipt', async () => {
  const create = vi.spyOn(mockDb.task, 'createMany').mockResolvedValueOnce({ count: 0 });
  try {
    expect(await complete()).not.toHaveProperty('repeatCreated');
  } finally { create.mockRestore(); }
});

test('a serialization conflict retries against the committed state and does not claim an existing child', async () => {
  const tx = vi.spyOn(mockDb, '$transaction').mockImplementationOnce(async () => {
    rows.set(task.id, { ...task, completed: true, completedAt: new Date() });
    rows.set('existing', { ...task, id: 'existing', sourceId: task.id, repeatPristine: true });
    throw Object.assign(new Error('transaction rolled back'), { code: 'P2034' });
  });
  try {
    expect(await complete()).not.toHaveProperty('repeatCreated');
    expect(tx).toHaveBeenCalledTimes(2);
    expect(next()).toMatchObject({ id: 'existing', repeatPristine: true });
  } finally { tx.mockRestore(); }
});
