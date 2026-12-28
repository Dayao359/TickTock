import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { useViewState } from '@/shared/lib/workspaceResume';

// Keep older links usable without leaving a standalone screen on the stack.
export default function LegacyTrashRoute() {
  const router = useRouter();
  useEffect(() => {
    useViewState.setState({ filter: 'trash' });
    router.dismissTo('/tasks');
  }, [router]);
  return null;
}
