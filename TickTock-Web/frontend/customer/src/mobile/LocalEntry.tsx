import { tr } from './language';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Workspace } from './workspace';
import { prefKey } from './MobileSettings';
import { changeArchive, createProfile, deleteProfile, enterLocal, listProfiles, readArchive, readBackupFile, selectProfile } from './local/storage';
import type { Backup, Profile } from './local/model';
import { TaskActions } from './components/TaskActions';
import { localClient } from './local/client';
import { TaskProvider } from '../store/TaskStore';
import MobileAppShell from './MobileAppShell';
import { LoaderCircle } from 'lucide-react';
import { DrawerIcon } from './components/DrawerIcon';
import { WorkspacePicture } from './components/WorkspacePhotos';
import { ReminderChecker } from '../App';
import { useOverlayBack } from './useOverlayBack';
import './local-entry.css';

export function LocalUsers() {
  useOverlayBack();
  const navigate = useNavigate();
  const location = useLocation();
  const [profiles, setProfiles] = useState<Awaited<ReturnType<typeof listProfiles>>>([]);
  const [selected, setSelected] = useState('');
  const [automatic, setAutomatic] = useState(() => localStorage.getItem('ticktock_mobile_mode') === 'local');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(location.state?.profileError ? tr('无法读取本地用户') : '');
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<'limit' | Backup>();
  const noticeDialog = useRef<HTMLDialogElement>(null);
  const backupInput = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const [edit, setEdit] = useState<{ kind: 'rename' | 'delete'; profile: Profile } | null>(null);
  const [name, setName] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const list = strip.current;
    if (!list || !selected) return;
    const reveal = () => {
      const tile = list.querySelector<HTMLElement>('[aria-pressed=true]');
      if (!tile) return;
      const item = tile.getBoundingClientRect();
      const view = list.getBoundingClientRect();
      if (item.left < view.left) list.scrollLeft += item.left - view.left;
      else if (item.right > view.right) list.scrollLeft += item.right - view.right;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [selected, profiles]);

  useEffect(() => {
    if (notice) noticeDialog.current?.showModal();
    else noticeDialog.current?.close();
  }, [notice]);
  useEffect(() => {
    if (edit) dialog.current?.showModal();
    else dialog.current?.close();
  }, [edit]);
  function openAction(kind: 'rename' | 'delete', profile: Profile) {
    if (lock.current) return;
    setError('');
    setName(profile.name);
    setEdit({kind, profile});
  }
  async function saveAction() {
    if (!edit || lock.current || (edit.kind === 'rename' && !name.trim())) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const id = edit.profile.id;
      if (edit.kind === 'rename') {
        await changeArchive(id, archive => { archive.profile.name = name.trim(); });
      } else {
        const result = await deleteProfile(id);
        if (result.removedActive) {
          setAutomatic(false);
          localStorage.setItem('ticktock_local_auto', '0');
          if (localStorage.getItem('ticktock_mobile_mode') === 'local') localStorage.setItem('ticktock_mobile_mode', 'choose');
        }
        if (selected === id) setSelected(result.active);
        for (const key of ['theme', 'start', 'taskStart']) localStorage.removeItem(prefKey(id, key));
        for (const key of ['focus-mode/', 'focus-face/']) localStorage.removeItem(key + id);
        if (sessionStorage.getItem('ticktock_upload_from') === id) sessionStorage.removeItem('ticktock_upload_from');
      }
      setProfiles(await listProfiles());
      setEdit(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('操作失败'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    let live = true;
    async function load() {
      const active = await enterLocal();
      const users = await listProfiles();
      if (live) {
        setProfiles(users);
        if (active && !users.some(user => user.id === active)) setError(tr('无法读取本地用户'));
        setSelected(users.find(user => user.id === active)?.id || users[0]?.id || '');
      }
    }
    load()
      .catch(() => {
        if (live) setError(tr('无法读取本地用户'));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, []);
  async function chooseBackup(file: File) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      setNotice(await readBackupFile(file));
    } catch (e) {
      setError(e instanceof Error ? tr(e.message) : tr('无法读取备份'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function act(add: boolean, backup?: Backup) {
    if (lock.current) return;
    if (add && profiles.length >= 5) {
      setNotice('limit');
      return;
    }
    lock.current = true;
    setBusy(true);
    setAdding(add);
    setError('');
    setNotice(undefined);
    try {
      if (add) {
        const id = await createProfile(backup);
        if (backup) setProfiles(rows => [...rows, { ...backup.profile, id }]);
        else setProfiles(await listProfiles());
        setSelected(id);
      } else {
        await selectProfile(selected);
        localStorage.setItem('ticktock_local_auto', automatic ? '1' : '0');
        navigate('/local', { replace: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('操作失败'));
    } finally {
      lock.current = false;
      setBusy(false);
      setAdding(false);
    }
  }
  return (
    <main className="mobile-entry profile-entry">
      <Link className="profile-back" to="/login" aria-label={tr('返回登录页')}>
        <DrawerIcon name="chevron-back" size={24} />
      </Link>
      <section>
        <h1>{tr('选择本地用户')}</h1>
        {busy && !profiles.length && !adding && <LoaderCircle className="profile-spinner" aria-label={tr('加载中')} />}
        <div className="profile-choices">
          {!!profiles.length && <div className="profile-strip" ref={strip}>
          {profiles.map((profile) => (
            <div key={profile.id} className="profile-tile"><TaskActions actions={[
              { label: '重命名', run: () => openAction('rename', profile) },
              { label: '删除', danger: true, run: () => openAction('delete', profile) },
            ]}>
            <button
              aria-label={profile.name}
              aria-pressed={selected === profile.id}
              disabled={busy}
              onClick={() => setSelected(profile.id)}
            >
              <span className="profile-avatar"><Workspace.Provider value={{ profileId: profile.id, client: localClient(profile.id) }}>
                <WorkspacePicture id={profile.avatar} label={tr('本地头像')} />
              </Workspace.Provider>{selected === profile.id && <i aria-hidden="true"><DrawerIcon name="checkmark" size={11} /></i>}</span>
              <span>{profile.name}</span>
            </button>
            </TaskActions></div>
          ))}
          </div>}
          {(!busy || adding || profiles.length > 0) && (
            <button className="profile-add" disabled={busy} onClick={() => void act(true)}>
              <span className="add-profile">
                {adding ? <LoaderCircle className="profile-spinner" /> : <DrawerIcon name="add" size={30} />}
              </span>
              {tr('添加用户')}
            </button>
          )}
        </div>
        <button className="mobile-primary" disabled={!selected || busy} onClick={() => void act(false)}>
          {busy && !adding && selected && !edit ? <LoaderCircle className="profile-spinner" aria-label={tr('登录')} /> : tr('登录')}
        </button>
        <label>
          <input type="checkbox" disabled={busy} checked={automatic} onChange={(e) => setAutomatic(e.target.checked)} />
          {tr('启动时默认进入本地模式')}
        </label>
        {error && !edit && <div className="profile-error">
          <p role="alert">{error}</p>
          <button disabled={busy} onClick={() => backupInput.current?.click()}>{tr('从备份恢复')}</button>
        </div>}
        <input type="file" hidden ref={backupInput} accept=".json,application/json" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void chooseBackup(file);
        }} />
      </section>
      <dialog ref={noticeDialog} className="app-prompt" onClick={e => { if (e.target === e.currentTarget) setNotice(undefined); }} aria-labelledby="profile-notice-title"
        onCancel={e => { e.preventDefault(); setNotice(undefined); }}>
        {notice === 'limit' ? <div>
          <h2 id="profile-notice-title">{tr('添加本地用户')}</h2>
          <p>{tr('最多可创建 {0} 个本地用户', 5)}</p>
          <footer><button type="submit" onClick={() => setNotice(undefined)}>{tr('确定')}</button></footer>
        </div> : notice && <div>
          <h2 id="profile-notice-title">{tr('恢复「{0}」', notice.profile.name)}</h2>
          <p>{tr('将备份恢复为新的本地档案，保留现有档案。')}</p>
          <footer>
            <button type="button" data-cancel onClick={() => setNotice(undefined)}>{tr('取消')}</button>
            <button type="submit" onClick={() => void act(true, notice)}>{tr('恢复')}</button>
          </footer>
        </div>}
      </dialog>
      <dialog ref={dialog} className={edit?.kind === 'delete' ? 'app-prompt' : 'quick-create-dialog profile-action-dialog'}
        onClick={e => { if (edit?.kind === 'delete' && e.target === e.currentTarget && !lock.current) setEdit(null); }} aria-labelledby="profile-action-title"
        onCancel={e => { e.preventDefault(); if (!lock.current) setEdit(null); }}>
        {edit && <form onSubmit={e => { e.preventDefault(); void saveAction(); }}>
          <h2 id="profile-action-title">{tr(edit.kind === 'rename' ? '重命名本地用户' : '删除本地用户')}</h2>
          {edit.kind === 'rename' ? <label>{tr('本地用户名称')}
            <input className="mobile-field" autoFocus required maxLength={100} value={name} onChange={e => setName(e.target.value)} />
          </label> : <p>{tr('删除「{0}」及其在本机的任务、打卡等记录？此操作无法撤销。', edit.profile.name)}</p>}
          {error && <p role="alert">{error}</p>}
          <footer><button type="button" data-cancel autoFocus={edit.kind === 'delete'} disabled={busy} onClick={() => setEdit(null)}>{tr('取消')}</button>
            <button type="submit" data-danger={edit.kind === 'delete'} disabled={busy || (edit.kind === 'rename' && !name.trim())}>{tr(edit.kind === 'rename' ? '保存' : '删除')}</button></footer>
        </form>}
      </dialog>
    </main>
  );
}

export default function LocalEntry() {
  const navigate = useNavigate();
  const [id, setId] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    enterLocal()
      .then(async (id) => {
        if (!id) { if (live) navigate('/local-users', { replace: true }); return; }
        const archive = await readArchive(id);
        if (archive.preferences.theme) localStorage.setItem(prefKey(id, 'theme'), archive.preferences.theme);
        if (archive.preferences.taskStart)
          localStorage.setItem(prefKey(id, 'taskStart'), archive.preferences.taskStart);
        if (archive.preferences.startPage) localStorage.setItem(prefKey(id, 'start'), archive.preferences.startPage);
        if (live) {
          localStorage.setItem(
            'ticktock_mobile_mode',
            localStorage.getItem('ticktock_local_auto') === '0' ? 'choose' : 'local',
          );
          setId(id);
        }
      })
      .catch(() => {
        if (live) setError('无法打开本地存储，请检查浏览器存储权限。');
      });
    return () => {
      live = false;
    };
  }, [navigate]);
  const workspace = useMemo(() => ({ profileId: id, client: localClient(id) }), [id]);
  if (!id)
    return (
      <main className="mobile-entry">
        <section>
          <p role="status">{error || '正在打开本地工作区…'}</p>
          {error && <>
            <Link to="/local-users" state={{ profileError: true }}>{tr('选择本地用户')}</Link>
            <Link to="/login?mode=account">{tr('登录同步账号')}</Link>
          </>}
        </section>
      </main>
    );
  return (
    <Workspace.Provider value={workspace}>
      <TaskProvider>
        <ReminderChecker />
        <MobileAppShell />
      </TaskProvider>
    </Workspace.Provider>
  );
}
