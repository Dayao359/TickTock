import { useEffect } from 'react';
import { useLanguage } from '@/shared/i18n';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { widgetOwner, widgetRows } from './model';
import { todayWidget } from './native';

export default function TodayWidgetSync() {
  const owner = useAuthStore(widgetOwner);
  const loading = useAuthStore(s => s.loading);
  const tasks = useWorkspaceStore(s => s.tasks);
  const groups = useWorkspaceStore(s => s.groups);
  const hydrated = useWorkspaceStore(s => s.hydrated);
  const language = useLanguage(s => s.language);
  useEffect(() => {
    if (!todayWidget || loading) return;
    const rows = owner && hydrated ? JSON.stringify(widgetRows(tasks)) : null;
    const lists = owner && hydrated ? JSON.stringify(groups.map(({ id, label }) => ({ id, label }))) : null;
    const write = todayWidget.publishWorkspace
      ? todayWidget.publishWorkspace(owner, rows, lists, language)
      : todayWidget.publish(owner, rows, language);
    void write.catch(() => {});
  }, [owner, loading, tasks, groups, hydrated, language]);
  return null;
}
