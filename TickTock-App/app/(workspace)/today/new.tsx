import { useTranslation } from '@/shared/i18n';
import { EmbeddedTaskEditor } from '@/features/tasks/screens/TaskDetailScreen';
import { useLocalSearchParams } from 'expo-router';
import { QUADRANT_TO_PRIORITY, type QuadrantKey } from '@/shared/lib/matrixUtils';
import type { Priority } from '@/shared/types';

export default function NewTodayTask() {
  const tr = useTranslation();
  const { quadrant, title, date, priority } = useLocalSearchParams<{ quadrant?: QuadrantKey; title?: string; date?: string; priority?: Priority }>();
  return (
    <EmbeddedTaskEditor
      id="new"
      initialPriority={quadrant ? QUADRANT_TO_PRIORITY[quadrant] : priority}
      initialTitle={title}
      initialDate={date}
      backLabel={quadrant ? tr("返回矩阵") : tr("返回今日")}
    />
  );
}
