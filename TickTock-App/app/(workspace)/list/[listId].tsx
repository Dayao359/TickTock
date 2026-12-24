import { useEffect } from 'react';
import { useViewState } from '@/shared/lib/workspaceResume';
import { useTranslation } from '@/shared/i18n';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { useUIStore } from '@/state/ui/useUIStore';
import { defaultListId } from '@/features/tasks/taskViews';

export default function CollectionRoute() {
  const tr = useTranslation();
  const { listId } = useLocalSearchParams<{ listId: string }>();
  const router = useRouter();
  const exists = useWorkspaceStore((s) => listId === defaultListId || s.groups.some((item) => item.id === listId));
  const loading = useWorkspaceStore((s) => s.loading || !s.hydrated);
  const isDark = useUIStore(s => s.isDark);
  useEffect(() => {
    if (!exists) return;
    useViewState.setState({ filter: 'lists', listId });
    router.dismissTo('/tasks');
  }, [exists, listId, router]);
  if (!exists) {
    return (
      <View className="flex-1 items-center justify-center" style={{ backgroundColor: isDark ? '#111827' : '#FFFFFF' }}>
        <Text className="text-gray-500">{loading ? tr("加载中…") : tr("清单不存在")}</Text>
        <Pressable onPress={router.back} className="p-3"><Text className="text-blue-500">{tr("返回")}</Text></Pressable>
      </View>
    );
  }
  return null;
}
