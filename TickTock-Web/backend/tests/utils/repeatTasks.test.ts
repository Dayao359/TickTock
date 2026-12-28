import type { Prisma } from '@prisma/client';
import { generateRepeatTasks } from '../../src/utils/repeatTasks';

vi.mock('../../src/prisma', () => ({ prisma: {} }));

async function following(input: Partial<Prisma.TaskCreateManyInput> & { date: string }) {
  const original = { id: 'source', userId: 'account', title: '例行任务', scheduleZone: 'Asia/Shanghai',
    repeatDays: 0, repeatAnchor: null, ...input };
  const findMany = vi.fn().mockResolvedValueOnce([original]).mockResolvedValueOnce([]);
  const createMany = vi.fn().mockResolvedValue({ count: 1 });
  const findFirst = vi.fn().mockResolvedValue({ id: 'child', createdAt: new Date() });
  const db = { task: { findMany, createMany, findFirst } } as unknown as Prisma.TransactionClient;
  await generateRepeatTasks(original.userId, original.id, db);
  return createMany.mock.calls[0]?.[0].data as Prisma.TaskCreateManyInput | undefined;
}

describe('work calendar integration', () => {
  beforeEach(() => { vi.useFakeTimers().setSystemTime(new Date('2025-01-01T02:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });

  test('legal workdays exclude holidays and include makeup Saturdays only when opted in', async () => {
    const weekday = { date: '2026-09-30', repeat: 'WEEKDAY' } as const;
    expect(await following(weekday)).toMatchObject({ date: '2026-10-01', legalWorkday: false });
    expect(await following({ ...weekday, legalWorkday: true })).toMatchObject({ date: '2026-10-08', legalWorkday: true });
    expect(await following({ ...weekday, legalWorkday: true, date: '2026-10-09' })).toMatchObject({ date: '2026-10-10' });
  });

  test('shifting across New Year keeps the original month and day on subsequent tasks', async () => {
    const shifted = await following({ date: '2025-01-01', repeat: 'YEARLY', restPolicy: 'previous' });
    expect(shifted).toMatchObject({ date: '2025-12-31', repeatMonth: 1, repeatAnchor: 1, restPolicy: 'previous' });
    expect(await following({ ...shifted, date: shifted!.date! })).toMatchObject({
      date: '2026-12-31', repeatMonth: 1, repeatAnchor: 1,
    });
  });

  test('a shifted Tuesday resumes on Tuesday, preserving the previous-day reminder', async () => {
    const shifted = await following({
      date: '2026-09-29', repeat: 'WEEKLY', restPolicy: 'next', reminder: '2026-09-28T01:00:00Z',
    });
    expect(shifted).toMatchObject({ date: '2026-10-08', repeatDays: 4, reminder: '2026-10-07T01:00:00.000Z' });
    expect(await following({ ...shifted, date: shifted!.date! })).toMatchObject({
      date: '2026-10-13', repeatDays: 4, reminder: '2026-10-12T01:00:00.000Z',
    });
  });

  test('expired reminders are suppressed once without losing their offsets', async () => {
    vi.setSystemTime(new Date('2026-10-07T02:00:00Z'));
    const shifted = await following({
      date: '2026-09-29', repeat: 'WEEKLY', restPolicy: 'next', reminder: '2026-09-28T01:00:00Z',
    });
    expect(shifted).toMatchObject({ date: '2026-10-08', reminderFired: true, reminder: '2026-10-07T01:00:00.000Z' });
    expect(await following({ ...shifted, date: shifted!.date! })).toMatchObject({
      date: '2026-10-13', reminderFired: false, reminder: '2026-10-12T01:00:00.000Z',
    });
  });

  test('no invalid row is created if no future makeup weekday is known', async () => {
    expect(await following({ date: '2099-12-31', repeat: 'WEEKLY', repeatDays: 64, restPolicy: 'skip' }))
      .toBeUndefined();
  });
});

test('completed online tasks keep their original history and create a single future occurrence on retry', async () => {
  vi.useFakeTimers().setSystemTime(new Date('2026-12-09T06:00:00Z'));
  const original = {
    id:'friday-report', userId:'account', title:'周报', content:'prepare', date:'2026-11-06',
    priority:'HIGH', repeat:'WEEKLY', repeatDays:40, repeatAnchor:null, scheduleZone:'Asia/Shanghai',
    subtasks:JSON.stringify([{id:'one',title:'核对',completed:true}]), reminder:'2026-11-05T16:15:00Z',
    attachments:'["image"]', tags:null, pinned:false, groupId:null,
  };
  const createMany = vi.fn().mockResolvedValue({count:1});
  const findMany = vi.fn().mockResolvedValueOnce([original]).mockResolvedValueOnce([])
    .mockResolvedValueOnce([original]).mockResolvedValueOnce([{sourceId:original.id}]);
  const child = { id: 'child', createdAt: new Date('2026-12-09T06:00:01.007Z') };
  const findFirst = vi.fn().mockResolvedValue(child);
  const db = { task: { findMany, createMany, findFirst } } as unknown as Prisma.TransactionClient;
  try {
    expect(await generateRepeatTasks(original.userId, original.id, db)).toEqual({
      repeatCreated: { id: child.id, createdAt: child.createdAt.toISOString() },
    });
    expect(await generateRepeatTasks(original.userId, original.id, db)).toBeUndefined();
    expect(findFirst).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledWith({skipDuplicates:true,data:expect.objectContaining({
      sourceId:original.id, date:'2026-12-11', repeatDays:40, completed:false, reminderFired:false,
      reminder:'2026-12-10T16:15:00.000Z', attachments:'["image"]', subtasks:'[{"id":"one","title":"核对","completed":false}]',
    })});
    expect(JSON.parse(original.subtasks)[0].completed).toBe(true);
  } finally { vi.useRealTimers(); }
});
