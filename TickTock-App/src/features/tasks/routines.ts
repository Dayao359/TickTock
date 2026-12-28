import { createContext } from 'react';
import { z } from 'zod';
import type { Task } from '@/shared/types';
import type { TaskCreateDetails } from '@/state/workspace/types';
import { t } from '@/shared/i18n';

const template = z.object({
  id: z.string(), title: z.string().min(1), steps: z.array(z.string().min(1)),
  groupId: z.string().nullable(), daily: z.boolean(),
  suggestDaily: z.boolean().optional(),
  // Keep the last generation receipt even when the corresponding task is purged.
  lastDay: z.string().optional(), lastTask: z.string().optional(),
});
export type Routine = z.infer<typeof template>;
export type RoutinePage = { kind: 'library'; origin?: { x: number; y: number } } | { kind: 'copy' | 'steps'; task: Task } | { kind: 'edit'; item: Routine };
export const RoutineContext = createContext<{
  items: Routine[];
  open: (page: RoutinePage) => void;
} | null>(null);

export function readTemplates(raw: string | null): Routine[] {
  if (raw !== null) return z.array(template).parse(JSON.parse(raw));
  // The presets never create real tasks until the user chooses to start one.
  return [
    { id: 'morning', title: t('晨间例程'), daily: false, suggestDaily: true, groupId: null,
      steps: [t('喝一杯温水'), t('整理床铺'), t('洗漱'), t('拉伸 10 分钟'), t('吃早餐'), t('确认今天的安排')] },
    { id: 'trip', title: t('旅行清单'), daily: false, groupId: null,
      steps: [t('核对车票和酒店订单'), t('带好身份证'), t('收拾换洗衣物'), t('装好充电器和充电宝'), t('关好门窗')] },
  ];
}

export function fromTask(task: Task, id: string): Routine {
  return { id, title: task.title, groupId: task.groupId, daily: false, steps: task.subtasks.map(s => s.title) };
}

export function due(item: Routine, day: string) {
  return item.daily && (!item.lastDay || item.lastDay < day);
}

export function newInstance(item: Routine, day: string, instanceId: string): TaskCreateDetails {
  return {
    date: day, priority: 'none', tags: [], attachments: [], content: '',
    subtasks: item.steps.map((title, index) => ({ title, id: instanceId + '.' + index, completed: false })),
  };
}
