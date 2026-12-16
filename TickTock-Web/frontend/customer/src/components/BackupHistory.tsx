import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod/v3';
import { isAxiosError } from 'axios';
import { activeSession, apiClient } from '../api/client';
import { tr, useMobileLanguage } from '../mobile/language';
import { SettingsModal, type SettingsOption } from '../mobile/components/SettingsDropdown';
import { useWorkspace } from '../mobile/workspace';
import { useAuth } from '../store/AuthStore';
import { useTaskStore } from '../store/TaskStore';
import './backup-history.css';

const count = z.number().int().nonnegative();
const historySchema = z.object({
  enabled: z.literal(true),
  retentionDays: count,
  versions: z.array(z.object({
    id: z.string().min(1),
    createdAt: z.string().datetime({ offset: true }),
    kind: z.enum(['daily', 'manual', 'before_restore']),
    counts: z.object({ tasks: count, groups: count, habits: count, countdowns: count,
      focusSessions: count, notifications: count, images: count }),
  })),
});
type History = z.infer<typeof historySchema>;
type Version = History['versions'][number];
const kinds = { daily: '自动备份', manual: '手动备份', before_restore: '恢复前的安全备份' };

export function useBackupHistory() {
  const { profileId } = useWorkspace();
  const { user, isAuthenticated } = useAuth();
  const { reloadData } = useTaskStore();
  const language = useMobileLanguage(state => state.language);
  const account = !profileId && isAuthenticated ? user?.id : undefined;
  const [result, setResult] = useState<{ account: string; history: History }>();
  const history = result && result.account === account ? result.history : undefined;
  const request = useRef(0);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Version>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const lifetime = useRef<AbortController | null>(null);

  const read = useCallback(async (signal: AbortSignal) => {
    const current = ++request.current;
    // An old server, including a proxy returning an HTML error, has no history UI.
    const reply = await apiClient.get<unknown, { success: boolean; data: unknown }>('/backups', { signal, silent: true, workspaceId: account,
      validateStatus: status => status === 401 || status === 404 || status === 200 });
    if (signal.aborted || current !== request.current || account !== activeSession()?.id) return;
    const parsed = historySchema.safeParse(reply.data);
    setResult(parsed.success && reply.success === true ? { account, history: parsed.data } : undefined);
  }, [account]);

  useEffect(() => {
    if (!account || activeSession()?.id !== account) return;
    const controller = new AbortController();
    lifetime.current = controller;
    function probe() {
      if (navigator.onLine !== false) void read(controller.signal).catch(() => { /* Optional server feature. */ });
    }
    probe();
    window.addEventListener('online', probe);
    return () => {
      window.removeEventListener('online', probe);
      controller.abort();
    };
  }, [account, read]);

  function close() {
    if (lock.current) return;
    if (selected) setSelected(undefined);
    else setOpen(false);
    setMessage('');
  }

  async function submit(version?: Version) {
    const signal = lifetime.current?.signal;
    if (lock.current || !account || activeSession()?.id !== account || !signal || signal.aborted) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    let committed = false;
    try {
      const path = version ? '/backups/' + encodeURIComponent(version.id) + '/restore' : '/backups';
      const reply = await apiClient.post<unknown, { success: boolean }>(path, version ? { confirm: true } : undefined,
        { silent: true, workspaceId: account, timeout: 120000 });
      if (signal.aborted || account !== activeSession()?.id) return;
      if (reply.success !== true) throw Error('Incomplete response');
      committed = true;
      setSelected(undefined);
      await Promise.all([read(signal), version && reloadData()]);
      setMessage(tr(version ? '已恢复所选版本，原数据已保留为安全备份。' : '已保存新备份。'));
    } catch (error) {
      if (signal.aborted) return;
      const status = isAxiosError(error) ? error.response?.status : undefined;
      if (committed) setMessage(tr('操作已完成，刷新失败。请重新打开工作区。'));
      else if (status === 429) setMessage(tr('操作次数已达上限，请稍后再试。'));
      else if (status === 413) setMessage(tr('工作区超过备份容量，请先导出文件备份。'));
      else if (status === 404) {
        setSelected(undefined);
        setMessage(tr('该备份已不可用，请重新打开设置。'));
      } else setMessage(tr('未能确认操作结果，请重新打开设置核对备份记录。'));
    } finally {
      lock.current = false;
      if (!signal.aborted) setBusy(false);
    }
  }

  const date = (iso: string) => new Date(iso).toLocaleString(language === 'en' ? 'en' : 'zh-CN');
  const label = tr('备份历史与恢复');
  const option: SettingsOption | undefined = history && account
    ? { key: 'history', label, icon: 'cloud-outline', select: () => setOpen(true) } : undefined;
  const dialog = open && history && option && <SettingsModal title={label} close={close}>
    <div className="backup-history" aria-busy={busy}>
      {selected ? <>
        <h2>{tr('确认恢复此版本？')}</h2>
        <p>{tr('将账号 {0} 的工作区恢复到 {1}。', user.email, date(selected.createdAt))}</p>
        <p role="alert">{tr('此操作会覆盖所有设备上的同步数据。服务器会先创建安全备份。请先保存其他设备上的编辑。')}</p>
        <button type="button" className="drawer-primary" data-risk disabled={busy}
          onClick={() => void submit(selected)}>{tr(busy ? '处理中…' : '确认覆盖并恢复')}</button>
      </> : <>
        <h2>{label}</h2>
        <p>{tr('服务器保留最近 {0} 天的备份。', history.retentionDays)}</p>
        <button type="button" className="drawer-primary" disabled={busy}
          onClick={() => void submit()}>{tr(busy ? '处理中…' : '立即备份')}</button>
        {!history.versions.length && <p>{tr('暂无备份记录')}</p>}
        <ul>{history.versions.map(version => {
          const c = version.counts;
          return <li key={version.id}>
            <button type="button" disabled={busy} onClick={() => { setSelected(version); setMessage(''); }}>
              {tr('恢复')}
            </button>
            <strong>{tr(kinds[version.kind])}</strong>
            <time dateTime={version.createdAt}>{date(version.createdAt)}</time>
            <small>{tr('任务 {0} · 清单 {1} · 打卡 {2} · 倒计时 {3}', c.tasks, c.groups, c.habits, c.countdowns)}</small>
            <small>{tr('专注 {0} · 通知 {1} · 图片 {2}', c.focusSessions, c.notifications, c.images)}</small>
          </li>;
        })}</ul>
      </>}
      {message && <p role="status">{message}</p>}
      <button type="button" className="prefs-cancel" disabled={busy} onClick={close}>{tr(selected ? '取消' : '关闭')}</button>
    </div>
  </SettingsModal>;
  return { option, dialog };
}
