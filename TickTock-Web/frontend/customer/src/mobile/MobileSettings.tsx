import { Feedback } from '../components/Feedback';
import SourceLink from '../../../SourceLink';
import { accountKey } from '../../../endpoints';
import { useBackupHistory } from '../components/BackupHistory';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useAuthStore } from '../store/AuthStore';
import { useTaskStore } from '../store/TaskStore';
import AccountEntitlements from '../components/AccountEntitlements';
import { SettingsDropdown, SettingsModal, type SettingsOption } from './components/SettingsDropdown';
import { tr } from './language';
import { accountBackup, importAccount } from './local/accountBackup';
import type { ImportMode } from './local/backupPlan';
import type { Backup, Profile } from './local/model';
import { changeArchive, importLocalRecords, listProfiles, portableBackup, readArchive, readBackupFile, selectProfile } from './local/storage';
import { uploadProfile } from './local/upload';
import { TAB_CONFIG } from './mobileConfig';
import { useWorkspace } from './workspace';

export function prefKey(identity: string, key: string) {
  return 'ticktock-mobile/' + identity + '/' + key;
}

const startPages = [
  ['tasks', TAB_CONFIG.tasks.label, 'checkbox-outline'], ['matrix', TAB_CONFIG.matrix.label, 'grid-outline'],
  ['focus', TAB_CONFIG.focus.label, 'timer-outline'], ['countdown', TAB_CONFIG.countdown.label, 'hourglass-outline'],
  ['stats', TAB_CONFIG.stats.label, 'bar-chart-outline'],
] as const;
const taskPages = [
  ['lists', '清单', 'list-outline'], ['today', '今日', 'today-outline'],
  ['done', '已完成', 'checkmark-circle-outline'], ['trash', '回收站', 'trash-outline'],
] as const;
type Popup = 'start' | 'taskStart' | 'data' | 'import';

export function WorkspaceSettings({ initialData = false, dataOnly = false }: { initialData?: boolean; dataOnly?: boolean }) {
  const { profileId } = useWorkspace();
  const { user, isAuthenticated } = useAuth();
  const { reloadData } = useTaskStore();
  const history = useBackupHistory();
  const identity = profileId || (user?.id ? accountKey(user.id) : '');
  const location = useLocation();
  const navigate = useNavigate();
  const popup: Popup | undefined = location.state?.settingsPopup;
  const [start, setStart] = useState(localStorage.getItem(prefKey(identity, 'start')) || 'tasks');
  const [taskStart, setTaskStart] = useState(localStorage.getItem(prefKey(identity, 'taskStart')) || 'today');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [pending, setPending] = useState<Backup>();
  const [handoff, setHandoff] = useState(() => initialData && !profileId ? sessionStorage.getItem('ticktock_upload_from') : null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const dismissedImport = useRef('');
  const target = profiles.find(p => p.id === profileId);
  const upload = handoff && profiles.find(p => p.id === handoff);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (popup !== 'import') {
      setPending(undefined);
    } else if (!pending && dismissedImport.current !== location.key) {
      // A reload or forward navigation cannot restore the file the user picked.
      dismissedImport.current = location.key;
      navigate(-1);
    }
  }, [popup, location.key]);
  useEffect(() => {
    let live = true;
    if (profileId || handoff || popup === 'data') listProfiles().then(rows => { if (live) setProfiles(rows); })
      .catch(() => { if (live) setMessage(tr('无法读取本地用户')); });
    return () => { live = false; };
  }, [profileId, popup === 'data', handoff]);

  function open(next: Popup) {
    navigate(location.pathname + location.search + location.hash, { state: { ...location.state, settingsPopup: next } });
  }
  const close = () => navigate(-1);
  async function run(job: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try { await job(); }
    catch (e) { if (mounted.current) setMessage(e instanceof Error ? tr(e.message) : tr('操作失败，请重试')); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  function defaultRow(key: 'start' | 'taskStart', title: string, choices: ReadonlyArray<readonly [string, string, string]>) {
    const value = key === 'start' ? start : taskStart;
    const items = choices.map(([id, label, icon]) => ({
      key: id, label: tr(label), icon, checked: value === id, select: () => void run(async () => {
        if (profileId) await changeArchive(profileId, a => {
          a.preferences = { ...a.preferences, [key === 'start' ? 'startPage' : key]: id };
        }, true);
        localStorage.setItem(prefKey(identity, key), id);
        (key === 'start' ? setStart : setTaskStart)(id);
      }),
    }));
    return <SettingsDropdown title={tr(title)} value={items.find(i => i.checked)?.label || tr(value)}
      expanded={popup === key} toggle={() => open(key)} close={close} disabled={busy} options={items} />;
  }
  async function exportBackup() {
    const backup = profileId ? portableBackup(await readArchive(profileId)) : await accountBackup(user.id);
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    if (blob.size > 128 * 1024 * 1024) throw Error(tr('备份超过 128 MB'));
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'TickTock-' + backup.profile.id + '-' + Date.now() + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    setMessage(tr('已生成备份文件'));
  }
  const dataOptions: SettingsOption[] = [
    ...(history.option ? [history.option] : []),
    { key: 'export', label: tr(profileId ? '导出本地备份' : '导出工作区备份'), icon: 'share-outline', select: () => void run(exportBackup) },
    { key: 'import', label: tr(profileId ? '导入本地备份' : '导入备份文件'), icon: 'document-outline', select: () => input.current?.click() },
  ];
  if (profileId) {
    dataOptions.push({ key: 'sync', label: tr('切换到同步模式'), icon: 'cloud-outline', select: () => {
      sessionStorage.removeItem('ticktock_upload_from');
      localStorage.setItem('ticktock_mobile_mode', 'choose');
      localStorage.setItem('ticktock_local_auto', '0');
      window.location.replace('/login?mode=account');
    } });
    for (const p of profiles.filter(p => p.id !== profileId)) dataOptions.push({
      key: p.id, label: tr('打开本地档案「{0}」', p.name), icon: 'folder-outline',
      select: () => void run(async () => {
        await selectProfile(p.id);
        navigate('/local', { replace: true, state: null });
        window.location.reload();
      }),
    });
  } else {
    for (const profile of profiles) dataOptions.push({
      key: profile.id, label: tr('上传本地档案「{0}」', profile.name), icon: 'cloud-outline',
      select: () => setHandoff(profile.id),
    });
  }
  async function chooseFile(file: File) {
    const backup = await readBackupFile(file);
    if (!mounted.current) return;
    setPending(backup);
    open('import');
  }
  function finishImport(mode?: ImportMode) {
    const backup = pending;
    close();
    setPending(undefined);
    if (!backup || !mode) return;
    void run(async () => {
      if (!profileId && (!user || useAuthStore.getState().user?.id !== user.id)) throw Error(tr('工作区已切换，请重新选择文件'));
      const result = profileId ? await importLocalRecords(backup, profileId, mode) : await importAccount(backup, user, mode);
      await reloadData();
      setMessage(tr('导入完成，新增 {0} 条，覆盖 {1} 条。', result.added, result.updated));
    });
  }
  function closeHandoff() {
    sessionStorage.removeItem('ticktock_upload_from');
    setHandoff(null);
  }
  return <div className="drawer-preferences">
    {!dataOnly && <><h3>{tr('外观')}</h3>
    <div className="drawer-pref-group">
      {defaultRow('start', '启动首页', startPages)}
      <div className="prefs-divider" />
      {defaultRow('taskStart', '任务默认分页', taskPages)}
    </div></>}
    <h3>{tr('数据')}</h3>
    <div className="drawer-pref-group">
      <SettingsDropdown title={tr('数据模式与备份')} value={tr(busy ? '处理中…' : profileId ? '本地' : '同步')}
        width={252} expanded={popup === 'data'} toggle={() => open('data')} close={close} disabled={busy} options={dataOptions} />
    </div>
    {history.dialog}
    {!dataOnly && <><h3>{tr('意见反馈')}</h3>
    <div className="drawer-pref-group"><Feedback compact tr={tr} /></div></>}
    <input ref={input} type="file" hidden accept=".json,application/json" aria-label={tr('导入备份文件')} onChange={e => {
      const file = e.target.files?.[0]; e.target.value = '';
      if (file) void run(() => chooseFile(file));
    }} />
    {popup === 'import' && pending && <SettingsModal title={tr('导入备份')} close={() => finishImport()}>
      <h2>{tr('导入备份')}</h2>
      <p>{tr('将 {0} 条记录导入{1}', pending.records.filter(r => r.value).length,
        tr(profileId ? '本地档案「{0}」' : '账号「{0}」', target?.name || user?.name || user?.email || ''))}</p>
      <button className="prefs-import-mode" onClick={() => finishImport('overwrite')}>
        {tr('覆盖模式')}<small>{tr('更新相同记录，补入缺少的记录，其余保留。')}</small>
      </button>
      <button className="prefs-import-mode" onClick={() => finishImport('append')}>
        {tr('新增模式')}<small>{tr('每条都添加为新记录，允许重复。')}</small>
      </button>
      <button className="prefs-cancel" onClick={() => finishImport()}>{tr('取消')}</button>
    </SettingsModal>}
    {upload && user && <SettingsModal title={tr('上传本地数据')} close={() => { if (!busy) closeHandoff(); }}>
      <h2>{tr('上传本地数据')}</h2><p>{tr('将「{0}」的本地数据上传到 {1}？', upload.name, user.email)}</p>
      {message && <p role="status">{message}</p>}
      <button className="drawer-primary" disabled={busy} onClick={() => void run(async () => {
        const count = await uploadProfile(upload.id, user, setMessage);
        await reloadData();
        closeHandoff();
        setMessage(tr('上传完成，共 {0} 条。', count));
      })}>{tr('上传')}</button>
      <button className="prefs-cancel" disabled={busy} onClick={closeHandoff}>{tr('取消')}</button>
    </SettingsModal>}
    {message && !upload && <p role="status" className="prefs-status">{message}</p>}
    {!profileId && isAuthenticated && user?.id && <AccountEntitlements key={identity} />}
    <SourceLink />
  </div>;
}
