import { useTranslation } from '@/shared/i18n';
import { useLocalSearchParams } from 'expo-router';
import { EmbeddedTaskEditor } from '@/features/tasks/screens/TaskDetailScreen';
import { taskFilterLabels } from '@/features/tasks/listMotion';

export default function FilterTaskRoute() {
  const tr = useTranslation();
  const { filter, taskId } = useLocalSearchParams<{
    filter: keyof typeof taskFilterLabels | 'matrix';
    taskId: string;
  }>();
  const source = filter === 'matrix' ? '矩阵' : taskFilterLabels[filter] ?? '任务';
  return <EmbeddedTaskEditor id={taskId} backLabel={tr("返回{0}", tr(source))} />;
}
