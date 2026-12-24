import { prisma } from '../../src/prisma';
import { TaskService } from '../../src/services/taskService';

vi.mock('../../src/prisma', () => ({
  prisma: {
    task: { create: vi.fn(), update: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), createMany: vi.fn() },
    taskGroup: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

const task = {
  title: '年报', date: '2026-12-31', repeat: 'YEARLY', repeatAnchor: 1, repeatMonth: 1,
  restPolicy: 'previous', legalWorkday: true, scheduleZone: 'Asia/Shanghai', repeatDays: 0,
};

test('create and edit persist policy preferences and support explicit resets', async () => {
  await TaskService.createTask('owner', task);
  expect(prisma.task.create).toHaveBeenCalledWith({ data: expect.objectContaining(task) });
  vi.mocked(prisma.task.findFirst).mockResolvedValueOnce(task as never);
  const reset = { repeatMonth: null, restPolicy: 'none', legalWorkday: false };
  await TaskService.updateTask('owner', 'task', reset);
  expect(prisma.task.update).toHaveBeenCalledWith({ where: { id: 'task' }, data: expect.objectContaining(reset) });
});

test.each(['json', 'csv'] as const)('the original schedule survives a %s export and import', async (format) => {
  vi.mocked(prisma.task.findMany).mockResolvedValueOnce([{ ...task, createdAt: new Date() }] as never);
  vi.mocked(prisma.task.createMany).mockResolvedValueOnce({ count: 1 });
  const { content } = await TaskService.exportTasks('owner', format);
  await TaskService.importTasks('owner', format, content);
  expect(prisma.task.createMany).toHaveBeenLastCalledWith({ data: [expect.objectContaining(task)] });
});

test('legacy files and invalid values default to the ordinary schedule', async () => {
  const data = [{ title: '旧任务' }, { title: '未知规则', restPolicy: 'unexpected', legalWorkday: 'false', repeatMonth: 13 }];
  vi.mocked(prisma.task.createMany).mockResolvedValueOnce({ count: 2 });
  await TaskService.importTasks('owner', 'json', JSON.stringify(data));
  const defaults = expect.objectContaining({ legalWorkday: false, restPolicy: 'none', repeatMonth: null });
  expect(prisma.task.createMany).toHaveBeenLastCalledWith({ data: [defaults, defaults] });
});

test.each(['json', 'csv'] as const)('completion %s keeps the actual timestamp and remaps links only within the import', async format => {
  const completedAt = new Date('2026-12-21T16:30:00.000Z');
  const base = { title: '维护', repeat: 'COMPLETION', repeatUnit: 'week', repeatInterval: 2, createdAt: new Date() };
  vi.mocked(prisma.task.findMany).mockResolvedValueOnce([
    { ...base, completedAt, completed: true, id: 'source', sourceId: 'foreign-task' },
    { ...base, completed: false, id: 'child', sourceId: 'source', repeatPristine: true },
  ] as never);
  vi.mocked(prisma.task.createMany).mockResolvedValueOnce({ count: 2 });
  const { content } = await TaskService.exportTasks('owner', format);
  await TaskService.importTasks('owner', format, content);
  const saved = vi.mocked(prisma.task.createMany).mock.calls.at(-1)?.[0]?.data;
  if (!Array.isArray(saved)) throw Error('Expected two imported rows');
  expect(saved[0]).toMatchObject({ completedAt: completedAt.toISOString(), repeatUnit: 'week', repeatInterval: 2, sourceId: null });
  expect(saved[0].id).not.toBe('source');
  expect(saved[1]).toMatchObject({ repeatPristine: true, sourceId: saved[0].id, completedAt: null });
});
