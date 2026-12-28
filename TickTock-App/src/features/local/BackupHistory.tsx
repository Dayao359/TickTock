import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { z } from 'zod';
import type { DropdownOption } from '@/features/settings/components/SettingsDropdown';
import { apiClient } from '@/shared/api/client';
import type { ApiResponse } from '@/shared/api/types';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import { appLocale, useTranslation } from '@/shared/i18n';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useUIStore } from '@/state/ui/useUIStore';
import { requestWorkspaceRefresh } from '@/state/workspace/live';
import { localProfileId, workspaceGeneration } from './context';

const count = z.number().int().nonnegative();
const versionSchema = z.object({
  id: z.string().min(1).refine(id => id !== '.' && id !== '..'),
  createdAt: z.string().datetime({ offset: true }),
  kind: z.enum(['daily', 'manual', 'before_restore']),
  counts: z.object({
    tasks: count, groups: count, habits: count, countdowns: count,
    focusSessions: count, notifications: count, images: count,
  }),
});
const historySchema = z.object({
  enabled: z.literal(true),
  retentionDays: count,
  versions: z.array(versionSchema),
});
type History = z.infer<typeof historySchema>;
type Version = z.infer<typeof versionSchema>;

async function readHistory() {
  const result = await apiClient.get<ApiResponse<unknown>>('/backups', { silent: true });
  const parsed = historySchema.safeParse(result.data);
  if (!result.success || !parsed.success) return;
  return parsed.data;
}

function accountId(auth: ReturnType<typeof useAuthStore.getState>) {
  return auth.privacyAccepted && auth.isAuthenticated && !auth.localId && !auth.loading && !auth.syncPending
    ? auth.user?.id : undefined;
}
function current(id: string, epoch: number) {
  return epoch === workspaceGeneration && !localProfileId && accountId(useAuthStore.getState()) === id;
}

// Negotiate support on opening the settings menu. Older services never show a disabled control.
export function useBackupHistory(open: boolean) {
  const tr = useTranslation();
  const id = useAuthStore(accountId);
  const epoch = workspaceGeneration;
  const [available, setAvailable] = useState<{ id: string; epoch: number; history: History }>();
  const [selected, setSelected] = useState<typeof available>();
  useEffect(() => {
    setAvailable(undefined);
    if (!open || !id || !current(id, epoch)) return;
    let active = true;
    void readHistory().then(history => {
      if (history && active && current(id, epoch)) setAvailable({ id, epoch, history });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [open, id, epoch]);

  const option: DropdownOption | undefined = available && available.id === id && available.epoch === epoch
    ? { key: 'history', icon: 'time-outline', label: tr('备份历史'), onSelect: () => {
      if (current(available.id, available.epoch)) setSelected(available);
    } } : undefined;
  const dialog = selected && selected.id === id && selected.epoch === epoch
    ? <BackupHistory {...selected} close={() => setSelected(undefined)} /> : null;
  return { option, dialog };
}

function BackupHistory({ id, epoch, history, close }: {
  id: string; epoch: number; history: History; close: () => void;
}) {
  const tr = useTranslation();
  const account = useAuthStore(s => s.user?.email || s.user?.name || id);
  const dark = useUIStore(s => s.isDark);
  const [list, setList] = useState(history);
  const [target, setTarget] = useState<Version>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const locked = useRef(false);
  const ink = dark ? '#F3F4F6' : '#1F2937';
  const muted = dark ? '#B6C1D0' : '#475569';
  const danger = dark ? '#FCA5A5' : '#B91C1C';
  const panel = dark ? '#1F2937' : '#FFFFFF';
  const surface = dark ? '#29374A' : '#F2F5FA';
  const labels = { daily: tr('每日自动备份'), manual: tr('手动备份'), before_restore: tr('恢复前安全备份') };
  const time = (item: Version) => new Date(item.createdAt).toLocaleString(appLocale());

  function back() {
    if (locked.current) return;
    if (!target) return close();
    setTarget(undefined);
    setConfirmed(false);
  }
  async function save(restore?: Version) {
    if (locked.current || !current(id, epoch) || (restore && (!confirmed || restore !== target))) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    try {
      const path = restore ? '/backups/' + encodeURIComponent(restore.id) + '/restore' : '/backups';
      const result = await apiClient.post<ApiResponse<unknown>>(path, restore ? { confirm: true } : undefined, { timeout: 120000 });
      if (!current(id, epoch)) return;
      if (!result.success) throw Error('Backup operation failed');
      if (restore) requestWorkspaceRefresh();
      const updated = await readHistory().catch(() => undefined);
      if (!current(id, epoch)) return;
      const success = restore ? tr('已恢复，正在同步各设备。') : tr('已保存备份。');
      if (updated) setList(updated);
      setMessage(success + (updated ? '' : tr('请重新打开备份历史查看最新版本。')));
    } catch {
      if (!current(id, epoch)) return;
      if (restore) requestWorkspaceRefresh();
      setMessage(tr('未能确认操作结果，请重新打开备份历史核对后再试。'));
    } finally {
      locked.current = false;
      setBusy(false);
      setTarget(undefined);
      setConfirmed(false);
    }
  }
  function button(label: string, onPress: () => void, destructive = false) {
    return <Pressable accessibilityRole="button" disabled={busy} accessibilityState={{ disabled: busy }}
      onPress={onPress} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.45 : 1 }}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: destructive ? danger : dark ? '#93C5FD' : '#1D4ED8' }}>{label}</Text>
    </Pressable>;
  }
  function summary(item: Version) {
    const n = item.counts;
    return <>
      <Text style={{ color: ink, fontWeight: '600' }}>{labels[item.kind]} · {time(item)}</Text>
      <Text style={{ color: muted, marginTop: 6, lineHeight: 21 }}>
        {tr('任务 {0} · 清单 {1} · 打卡 {2} · 倒计时 {3} · 专注 {4} · 通知 {5} · 图片 {6}',
          n.tasks, n.groups, n.habits, n.countdowns, n.focusSessions, n.notifications, n.images)}
      </Text>
    </>;
  }
  return <MotionModal transparent visible animationType="fade" onRequestClose={back}>
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#0007', padding: 20 }}>
      <View accessibilityViewIsModal style={{ maxHeight: '88%', width: '100%', maxWidth: 440, padding: 20,
        borderRadius: 20, backgroundColor: panel }}>
        <Text accessibilityRole="header" style={{ color: ink, fontSize: 20, fontWeight: '700' }}>
          {target ? tr('确认恢复') : tr('备份历史')}
        </Text>
        <Text style={{ marginVertical: 8, color: muted }}>{account}</Text>
        <EdgeScrollView key={target ? 'confirm' : 'history'} edgeColor={panel} contentContainerStyle={{ gap: 10 }}>
          {target ? <>
            {summary(target)}
            <Text style={{ color: danger, lineHeight: 22 }}>
              {tr('将用此版本覆盖当前账号的同步数据，所有已连接设备都会受到影响。请先保存并停止其他设备上的编辑。')}
            </Text>
            <Text style={{ color: muted }}>{tr('恢复前，服务器会自动保存当前数据的安全备份。')}</Text>
            {confirmed
              ? button(tr('确认覆盖并恢复'), () => void save(target), true)
              : button(tr('我已了解风险，继续'), () => setConfirmed(true))}
          </> : <>
            <Text style={{ color: muted }}>{tr('服务器每日自动备份，保留 {0} 天。', list.retentionDays)}</Text>
            {button(tr('立即备份'), () => void save())}
            {list.versions.length === 0 && <Text style={{ color: muted }}>{tr('暂无备份版本')}</Text>}
            {list.versions.map(item => <View key={item.id} style={{ padding: 12, backgroundColor: surface, borderRadius: 12 }}>
              {summary(item)}
              {button(tr('恢复此版本'), () => { setMessage(''); setTarget(item); })}
            </View>)}
          </>}
        </EdgeScrollView>
        {(busy || !!message) && <Text accessibilityLiveRegion="polite" style={{ color: ink, marginTop: 8 }}>
          {busy ? tr('处理中…') : message}
        </Text>}
        {button(target ? tr('取消') : tr('关闭'), back)}
      </View>
    </View>
  </MotionModal>;
}
