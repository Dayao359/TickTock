import { router } from 'expo-router';
import { create } from 'zustand';
import { workspaceGeneration } from '@/features/local/context';

export const useTaskFocus = create<{
  request: { taskId: string; workspace: number } | null;
  revision: number;
}>(() => ({ request: null, revision: 0 }));

export function openTaskFocus(taskId: string) {
  useTaskFocus.setState({ request: { taskId, workspace: workspaceGeneration } });
  router.navigate('/focus');
}

export function focusHistoryChanged() {
  useTaskFocus.setState(state => ({ revision: state.revision + 1 }));
}
