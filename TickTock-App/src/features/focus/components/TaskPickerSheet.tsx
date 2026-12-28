import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { defaultListId, listIdFor, taskLists } from '@/features/tasks/taskViews';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import type { Task } from '@/shared/types';

type Props = { selected: string | null; select: (id: string | null) => void };

function TaskGroups({ selected, select }: Props) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const color = dark ? '#f3f4f6' : '#1f2937';
  const muted = dark ? '#9ca3af' : '#64748b';
  const accent = dark ? '#ffab72' : '#bd4307';
  const tasks = useWorkspaceStore(s => s.tasks);
  const groups = useWorkspaceStore(s => s.groups);
  const name = useWorkspaceStore(s => s.defaultListName) || tr('默认清单');
  const lists = useMemo(() => {
    const all = taskLists(groups, name).map(group => ({ ...group, tasks: [] as Task[] }));
    const byId = new Map(all.map(list => [list.id, list]));
    for (const task of tasks) {
      if (task.deleted || task.completed) continue;
      const list = byId.get(listIdFor(task)) ?? byId.get(defaultListId);
      list?.tasks.push(task);
    }
    return all.filter(list => list.tasks.length);
  }, [groups, name, tasks]);
  const [expanded, setExpanded] = useState(() => lists.find(list => list.tasks.some(t => t.id === selected))?.id);
  const choice = (id: string | null, title: string) => (
    <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: selected === id }}
      onPress={() => select(id)}
      style={{ flexDirection: 'row', minHeight: 46, alignItems: 'center', paddingLeft: id ? 30 : 8, paddingRight: 8 }}>
      <Text numberOfLines={1} style={{ flex: 1, color: id === selected ? accent : id ? color : muted }}>{title}</Text>
      {id === selected && <Ionicons name="checkmark" size={18} color={accent} />}
    </Pressable>
  );
  return <>
    <Text style={{ fontSize: 18, fontWeight: '600', color, paddingHorizontal: 8, paddingVertical: 8 }}>{tr('选择任务')}</Text>
    <EdgeScrollView edgeColor={dark ? '#1F2937' : '#FFFFFF'} showsVerticalScrollIndicator={false} style={{ flexGrow: 0 }}>
      {choice(null, tr('不关联任务'))}
      {lists.map(list => {
        const open = list.id === expanded;
        return <View key={list.id} style={{ borderTopWidth: 1, borderColor: dark ? '#374151' : '#f3f4f6' }}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
            onPress={() => setExpanded(open ? undefined : list.id)}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 8, gap: 10 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: list.color }} />
            <Text numberOfLines={1} style={{ flex: 1, fontWeight: '500', color }}>{list.label}</Text>
            <Text style={{ color: muted }}>{list.tasks.length}</Text>
            <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={muted} />
          </Pressable>
          {open && list.tasks.map(task => choice(task.id, task.title))}
        </View>;
      })}
    </EdgeScrollView>
  </>;
}

export default function TaskPickerSheet({ open, close, select, selected }: Props & { open: boolean; close: () => void }) {
  return <BottomSheet isOpen={open} onClose={close} scrollable={false}>
    <TaskGroups selected={selected} select={id => { select(id); close(); }} />
  </BottomSheet>;
}
