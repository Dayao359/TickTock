import { useTranslation } from '@/shared/i18n';
import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import SettingsDropdown, { type DropdownControls, type DropdownOption } from '@/features/settings/components/SettingsDropdown';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { requestWorkspaceRefresh } from '@/state/workspace/live';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { profiles, selection } from './database';
import { exportBackup, importLocalRecords, pickBackup } from './backup';
import { exportAccount, importAccount } from './accountBackup';
import { useBackupHistory } from './BackupHistory';
import { BackupImportDialog } from './BackupImportDialog';
import type { ImportMode } from './backupPlan';
import type { Backup, Profile } from './model';
import { workspaceGeneration } from './context';
import { showToast } from '@/shared/components/ui/Toast';
import { useUIStore } from '@/state/ui/useUIStore';

export default function DataModeMenu(controls: DropdownControls) {
  const tr = useTranslation();
  const { user, localId, enterLocal, logout } = useAuthStore();
  const [archives, setArchives] = useState<Profile[]>([]);
  const [pending, setPending] = useState<{ backup: Backup; generation: number }>();
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const history = useBackupHistory(controls.open);
  const dark = useUIStore(s => s.isDark);
  useEffect(() => {
    if (!controls.open || !localId) return;
    let active = true;
    profiles().then(items => { if (active) setArchives(items); }).catch(() => undefined);
    return () => { active = false; };
  }, [controls.open, localId]);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setStatus('');
    try { await action(); }
    catch (e) { setStatus(e instanceof Error ? e.message : String(e)); }
    finally { lock.current = false; setBusy(false); }
  }
  async function save() {
    let path: string | undefined;
    if (localId) {
      const profile = await selection();
      if (!profile || profile.id !== localId) throw Error(tr("本地档案已变化，请重新打开设置"));
      path = await exportBackup(profile);
    } else {
      if (!user?.id) throw Error(tr("请登录后导出"));
      path = await exportAccount(user.id);
    }
    if (path) showToast(tr("备份已保存\n") + path, 'success', { position: 'bottom', duration: 4000 });
  }
  async function pick() {
    const generation = workspaceGeneration;
    const backup = await pickBackup();
    if (backup && workspaceGeneration === generation) setPending({ backup, generation });
  }
  function choose(mode: ImportMode | null) {
    setPending(undefined);
    if (!pending || !mode) return;
    void run(async () => {
      if (workspaceGeneration !== pending.generation) throw Error(tr("工作区已切换，请重新选择文件"));
      if (!localId && !user?.id) throw Error(tr("请登录后导入"));
      const result = localId ? await importLocalRecords(pending.backup, localId, mode)
        : await importAccount(pending.backup, user!.id!, user!.email, mode);
      if (workspaceGeneration !== pending.generation) return;
      setStatus(tr('导入完成，新增 {0} 条，覆盖 {1} 条。', result.added, result.updated));
      if (localId) await useWorkspaceStore.getState().reloadData();
      else requestWorkspaceRefresh();
    });
  }
  const options: DropdownOption[] = [
    { key: 'export', label: tr("导出本地备份"), icon: 'share-outline', onSelect: () => void run(save) },
    { key: 'import', label: tr("导入本地备份"), icon: 'document-outline', onSelect: () => void run(pick) },
  ];
  if (history.option) options.push(history.option);
  if (localId) {
    options.push({ key: 'sync', label: tr("切换到同步模式"), icon: 'cloud-outline', onSelect: () => void run(logout) });
    for (const p of archives.filter(p => p.id !== localId)) options.push({
      key: p.id, label: tr('打开本地档案「{0}」', p.name), icon: 'folder-outline', onSelect: () => void run(() => enterLocal(p.id)),
    });
  }
  return <>
    <SettingsDropdown {...controls} title={tr("数据模式与备份")} value={busy ? tr("处理中…") : localId ? tr("本地") : tr("同步")} options={options}
      menuWidth={252} disabled={busy || !!pending} />
    {!!status && <Text accessibilityLiveRegion="polite" selectable style={{ color: dark ? '#F3F4F6' : '#1F2937', marginBottom: 8 }}>{status}</Text>}
    {history.dialog}
    {pending && <BackupImportDialog target={tr(localId ? '本地档案「{0}」' : '账号「{0}」', user?.name || user?.email || '')}
      count={pending.backup.records.filter(r => r.value).length} onChoose={choose} />}
  </>;
}
