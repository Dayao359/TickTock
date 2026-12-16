import { prisma } from '../../src/prisma';
import { FocusSessionService } from '../../src/services/focusSessionService';

vi.mock('../../src/prisma', () => ({
  prisma: { focusSession: { aggregate: vi.fn() } },
}));

test('sums all sessions for the signed-in user and selected task, including empty history', async () => {
  const aggregate = vi.mocked(prisma.focusSession.aggregate);
  aggregate.mockResolvedValueOnce({ _count: 121, _sum: { duration: 14400 } } as never);
  expect(await FocusSessionService.taskSummary('owner', 'weekly-report')).toEqual({ seconds: 14400, sessions: 121 });
  expect(aggregate).toHaveBeenCalledWith({
    where: { userId: 'owner', taskId: 'weekly-report' }, _sum: { duration: true }, _count: true,
  });
  aggregate.mockResolvedValueOnce({ _count: 0, _sum: { duration: null } } as never);
  expect(await FocusSessionService.taskSummary('owner', 'new-task')).toEqual({ seconds: 0, sessions: 0 });
});
