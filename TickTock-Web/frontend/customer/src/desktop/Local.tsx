import { useEffect, useMemo, useState } from 'react';
import { HardDrive, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Workspace } from '../mobile/workspace';
import { localClient } from '../mobile/local/client';
import { changeArchive, createProfile, deleteProfile, enterLocal, listProfiles, readArchive, selectProfile } from '../mobile/local/storage';
import type { Profile } from '../mobile/local/model';
import { TaskProvider } from '../store/TaskStore';
import { ReminderChecker } from '../App';
import Main from '../pages/Main';

export function DesktopProfiles() {
  const navigate = useNavigate();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [current, setCurrent] = useState('');
  const [edit, setEdit] = useState<{ id: string; action: 'rename' | 'delete' }>();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [automatic, setAutomatic] = useState(() => localStorage.getItem('ticktock_desktop_mode') === 'local');
  useEffect(() => {
    let alive = true;
    (async () => {
      const active = await enterLocal();
      const users = await listProfiles();
      if (alive) { setProfiles(users); setCurrent(active); }
    })().catch(() => { if (alive) setError('无法读取本地档案，请检查浏览器存储权限'); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, []);
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await work(); setProfiles(await listProfiles()); setEdit(undefined); }
    catch (e) { setError(e instanceof Error ? e.message : '操作失败，请重试'); }
    finally { setBusy(false); }
  }
  function save() {
    if (!edit) return;
    void run(async () => {
      if (edit.action === 'rename') await changeArchive(edit.id, a => { a.profile.name = name.trim(); });
      else {
        const result = await deleteProfile(edit.id);
        setCurrent(result.active);
        for (const key of ['ticktock_focus_settings', 'ticktock_focus_sessions', 'ticktock_timer_state'])
          localStorage.removeItem(key + '/' + edit.id);
      }
    });
  }
  return <main className="pc-entry"><section className="pc-card pc-profiles">
    <div className="pc-brand"><HardDrive size={22}/>TickTock</div><h1>本地档案</h1>
    <p>任务和记录保存在这个浏览器，每个档案独立使用。</p>
    <ul>{profiles.map(profile => <li key={profile.id}>
      <span className="pc-avatar">{profile.name.slice(0, 1)}</span>
      <div className="pc-profile-name"><strong>{profile.name}</strong>{profile.id === current && <small>上次使用</small>}</div>
      {edit?.id !== profile.id && <><button disabled={busy} onClick={() => { setEdit({ id: profile.id, action: 'rename' }); setName(profile.name); }}>重命名</button>
        <button disabled={busy} onClick={() => setEdit({ id: profile.id, action: 'delete' })}>删除</button>
        <button disabled={busy} className="pc-primary" aria-label={'进入 ' + profile.name} onClick={() => void run(async () => {
          await selectProfile(profile.id);
          localStorage.setItem('ticktock_desktop_mode', automatic ? 'local' : 'choose');
          navigate('/local');
        })}>进入</button></>}
      {edit?.id === profile.id && <form className="pc-inline-edit" onSubmit={e => { e.preventDefault(); save(); }}>
        {edit.action === 'rename' ? <input autoFocus aria-label="档案名称" required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
          : <span>永久删除此档案及其中的记录？</span>}
        <button disabled={busy || (edit.action === 'rename' && !name.trim())}>{edit.action === 'rename' ? '保存' : '确认删除'}</button>
        <button type="button" disabled={busy} onClick={() => setEdit(undefined)}>取消</button></form>}
    </li>)}</ul>
    {profiles.length < 5 && <button className="pc-local" disabled={busy} onClick={() => void run(async () => {
      await createProfile();
    })}><Plus size={18}/>添加本地档案</button>}
    {error && <p role="alert">{error}</p>}
    <label className="pc-check"><input type="checkbox" checked={automatic} onChange={e => {
      setAutomatic(e.target.checked); localStorage.setItem('ticktock_desktop_mode', e.target.checked ? 'local' : 'choose');
    }}/>启动时默认进入本地模式</label>
    <nav><Link to="/login" onClick={() => localStorage.setItem('ticktock_desktop_mode', 'account')}>使用同步账号</Link></nav>
  </section></main>;
}

export default function DesktopLocal() {
  const [profile, setProfile] = useState<Profile>();
  const [error, setError] = useState('');
  const navigate = useNavigate();
  useEffect(() => {
    let alive = true;
    (async () => {
      const id = await enterLocal();
      if (!id) { if (alive) navigate('/local-users', { replace: true }); return; }
      const { profile } = await readArchive(id);
      if (alive) setProfile(profile);
    })().catch(() => { if (alive) setError('无法打开本地档案，请检查浏览器存储权限'); });
    return () => { alive = false; };
  }, [navigate]);
  const workspace = useMemo(() => profile && ({ profileId: profile.id, client: localClient(profile.id) }), [profile]);
  if (!workspace || !profile) return <main className="pc-entry"><p role="status">{error || '正在打开本地档案…'} {error && <Link to="/local-users">返回档案管理</Link>}</p></main>;
  return <Workspace.Provider key={profile.id} value={workspace}><TaskProvider>
    <ReminderChecker/><div className="pc-workspace">
      <header><HardDrive size={16}/>本地模式 <strong>{profile.name}</strong><Link to="/local-users">管理档案</Link></header>
      <Main />
    </div>
  </TaskProvider></Workspace.Provider>;
}
