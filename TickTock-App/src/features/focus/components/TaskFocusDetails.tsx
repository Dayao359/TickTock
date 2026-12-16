import { onWorkspaceRefresh } from '@/state/workspace/live';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { focusApi } from '../api/focusApi';
import { openTaskFocus, useTaskFocus } from '../taskFocus';

export default function TaskFocusDetails({ taskId, completed }: { taskId: string; completed: boolean }) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const revision = useTaskFocus(s => s.revision);
  const [summary, setSummary] = useState<{ seconds: number; sessions: number } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let version = 0;
    const read = async (silent = false) => {
      const request = ++version;
      try {
        const result = await focusApi.taskSummary(taskId, silent);
        if (request === version) { setSummary(result.data); setFailed(false); }
      } catch {
        if (request === version && !silent) setFailed(true);
      }
    };
    void read();
    const unsubscribe = onWorkspaceRefresh(['focus-sessions'], () => read(true));
    return () => { version++; unsubscribe(); };
  }, [taskId, revision]);

  const color = dark ? '#ffb88f' : '#a23e0b';
  return <View style={{ gap: 6, marginBottom: 14 }}>
    {!completed && <Pressable accessibilityRole="button" onPress={() => openTaskFocus(taskId)}
      style={{ alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center',
        paddingHorizontal: 14, borderRadius: 12, gap: 8, backgroundColor: dark ? '#422c23' : '#fff0e7' }}>
      <Ionicons name="play" color={color} size={16} />
      <Text style={{ color, fontWeight: '600' }}>{tr("进入专注")}</Text>
    </Pressable>}
    <Text style={{ color: dark ? '#aab5c4' : '#536173' }}>
      {failed ? tr("暂时无法读取专注记录") : summary
        ? tr("累计专注 {0} 分钟 · {1} 次", Math.floor(summary.seconds / 60), summary.sessions)
        : tr("正在读取专注记录…")}
    </Text>
  </View>;
}
