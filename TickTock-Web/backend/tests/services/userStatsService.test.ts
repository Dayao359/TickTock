import { prisma } from '../../src/prisma';
import { UserStatsService } from '../../src/services/userStatsService';

vi.mock('../../src/prisma', () => ({
  prisma: {
    task: { count: vi.fn(), groupBy: vi.fn() },
    focusSession: { aggregate: vi.fn(), findMany: vi.fn() },
  },
}));

beforeEach(() => {
  vi.useFakeTimers().setSystemTime(new Date(2026, 11, 11, 12));
  vi.clearAllMocks();
  vi.mocked(prisma.task.count).mockResolvedValue(0);
  vi.mocked(prisma.task.groupBy)
    .mockResolvedValue([])
    .mockResolvedValueOnce([{ date: '2026-12-10', _count: 1 }] as never);
  vi.mocked(prisma.focusSession.aggregate).mockResolvedValue({ _sum: { duration: 180 }, _count: 2 } as never);
  vi.mocked(prisma.focusSession.findMany).mockResolvedValue([]);
});

afterEach(() => vi.useRealTimers());

test('preserves the seven-day default and keeps completed tasks out of the focus series', async () => {
  const { charts } = await UserStatsService.getStats('account');
  expect(charts.dailyCompletion).toHaveLength(7);
  expect(charts.dailyCompletion).toContainEqual({ date: '2026-12-10', count: 1 });
  expect(charts.dailyFocus).toHaveLength(7);
  expect(charts.dailyFocus.every(({ minutes }) => minutes === 0)).toBe(true);
});

test('returns 30 matching date buckets and aggregates seconds before converting to whole minutes', async () => {
  vi.mocked(prisma.focusSession.findMany).mockResolvedValue([
    { startedAt: new Date(2026, 10, 27, 0), duration: 75 },
    { startedAt: new Date(2026, 10, 27, 23, 59), duration: 105 },
  ] as never);

  const { charts } = await UserStatsService.getStats('account', 30);
  expect(charts.dailyFocus).toHaveLength(30);
  expect(charts.dailyFocus[0]).toEqual({ date: '2026-11-12', minutes: 0, seconds: 0 });
  expect(charts.dailyFocus.at(-1)).toEqual({ date: '2026-12-11', minutes: 0, seconds: 0 });
  expect(charts.dailyFocus.filter(({ minutes }) => minutes > 0)).toEqual([
    { date: '2026-11-27', minutes: 3, seconds: 180 },
  ]);
  expect(charts.dailyFocus.map(({ date }) => date)).toEqual(
    charts.dailyCompletion.map(({ date }) => date),
  );
  expect(prisma.focusSession.findMany).toHaveBeenCalledWith({
    where: {
      userId: 'account',
      startedAt: { gte: new Date(2026, 10, 12), lt: new Date(2026, 11, 12) },
    },
    select: { startedAt: true, duration: true },
  });
});

test('keeps sub-minute seconds and floors per-day and aggregate minutes', async () => {
  vi.mocked(prisma.focusSession.aggregate).mockResolvedValue({ _sum: { duration: 119 }, _count: 2 } as never);
  vi.mocked(prisma.focusSession.findMany).mockResolvedValue([
    { startedAt: new Date(2026, 11, 10, 9), duration: 59 },
    { startedAt: new Date(2026, 11, 11, 9), duration: 60 },
  ] as never);

  const { charts, focus } = await UserStatsService.getStats('account');
  expect(charts.dailyFocus.slice(-2)).toEqual([
    { date: '2026-12-10', minutes: 0, seconds: 59 },
    { date: '2026-12-11', minutes: 1, seconds: 60 },
  ]);
  expect(focus).toMatchObject({ totalMinutes: 1, weekMinutes: 1, todayMinutes: 1 });
});
