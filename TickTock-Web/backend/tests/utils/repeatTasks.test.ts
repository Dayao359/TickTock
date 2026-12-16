import type { Prisma } from '@prisma/client';
import { generateRepeatTasks } from '../../src/utils/repeatTasks';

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
  const db = {task:{findMany,createMany}} as unknown as Prisma.TransactionClient;
  try {
    await generateRepeatTasks(original.userId, original.id, db);
    await generateRepeatTasks(original.userId, original.id, db);
    expect(createMany).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledWith({skipDuplicates:true,data:expect.objectContaining({
      sourceId:original.id, date:'2026-12-11', repeatDays:40, completed:false, reminderFired:false,
      reminder:'2026-12-10T16:15:00.000Z', attachments:'["image"]', subtasks:'[{"id":"one","title":"核对","completed":false}]',
    })});
    expect(JSON.parse(original.subtasks)[0].completed).toBe(true);
  } finally { vi.useRealTimers(); }
});
