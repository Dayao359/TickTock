import { useTranslation } from '@/shared/i18n';
import { useLocalSearchParams } from 'expo-router';
import { EmbeddedTaskEditor } from '@/features/tasks/screens/TaskDetailScreen';
import type { Priority } from '@/shared/types';
import { groupIdFor } from '@/features/tasks/taskViews';

export default function CollectionTaskRoute() {
  const tr = useTranslation();
  const { listId, taskId, title, date, priority } = useLocalSearchParams<{ listId: string; taskId: string; title?: string; date?: string; priority?: Priority }>();
  const draft = taskId === 'new' ? { initialTitle: title, initialDate: date, initialPriority: priority } : {};
  return <EmbeddedTaskEditor id={taskId} backLabel={tr("返回清单")} initialGroupId={groupIdFor(listId)} {...draft} />;
}
