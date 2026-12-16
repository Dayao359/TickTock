import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../api/client';
import { useAuth } from '../../store/AuthStore';
import { tr } from '../language';
import { changeArchive } from '../local/storage';
import { useWorkspace } from '../workspace';
import { DrawerIcon } from './DrawerIcon';
import { WorkspacePicture, storePhoto } from './WorkspacePhotos';

export type DrawerIdentity = { name: string; email: string; avatar?: string };

export function DrawerAvatar({ person }: { person: DrawerIdentity }) {
  const avatar = person.avatar;
  return <span className="drawer-avatar">
    {avatar?.startsWith('tt-') ? <WorkspacePicture id={avatar} label={tr('头像')} androidAvatar />
      : avatar && /^(https?:\/\/|\/)/.test(avatar) ? <img src={avatar} alt={tr('头像')} />
      : person.name.charAt(0).toUpperCase() || '?'}
  </span>;
}

export function DrawerProfile({ person, onSaved }: { person: DrawerIdentity; onSaved: (person: DrawerIdentity) => void }) {
  const { profileId } = useWorkspace();
  const { user, verifySession } = useAuth();
  const [name, setName] = useState(person.name);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const chooser = useRef<HTMLDialogElement>(null);
  function pick(next?: File) {
    if (next) {
      setFile(next);
      setError('');
    }
    chooser.current?.close();
  }
  const locked = useRef(false);
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function save() {
    const next = name.trim();
    if (locked.current || !next) return;
    const rule = '用户名限 1–6 个字符，仅支持汉字、英文字母、数字和下划线。';
    if (next !== person.name && !/^(?:(?=\p{L})\p{Script=Han}|[A-Za-z0-9_]){1,6}$/u.test(next)) {
      setError(tr(rule)); return;
    }
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      const avatar = file ? await storePhoto(file, profileId, user) : person.avatar;
      if (profileId) await changeArchive(profileId, archive => {
        archive.profile.name = next;
        if (file && avatar) archive.profile.avatar = avatar;
      });
      else {
        await apiClient.put('/auth/profile', { ...(next !== person.name ? { name: next } : {}), ...(file ? { avatar } : {}) });
        await verifySession();
      }
      onSaved({ ...person, name: next, avatar });
    } catch (e) {
      setError(e instanceof Error ? e.message : tr('更新失败，请重试'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return <form className="drawer-profile-form" onSubmit={e => { e.preventDefault(); void save(); }}>
    <button className="drawer-avatar-picker" type="button" disabled={busy} onClick={() => chooser.current?.showModal()}>
      {preview ? <span className="drawer-avatar"><img src={preview} alt={tr('头像')} /></span> : <DrawerAvatar person={person} />}
      <i><DrawerIcon name="camera" size={16} /></i>
      <small>{tr('点击更换头像')}</small>
    </button>
    <dialog className="avatar-source app-prompt" ref={chooser} onCancel={event => event.stopPropagation()} aria-label={tr('更换头像')} onClick={event => {
      if (event.target === event.currentTarget) chooser.current?.close();
    }}>
      <h3>{tr('更换头像')}</h3>
      <footer>
        <button type="button" onClick={() => camera.current?.click()}>{tr('拍照')}</button>
        <button type="button" onClick={() => input.current?.click()}>{tr('从相册选择')}</button>
        <button type="button" data-cancel onClick={() => chooser.current?.close()}>{tr('取消')}</button>
      </footer>
      <input type="file" ref={input} hidden accept="image/*" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <input type="file" ref={camera} hidden accept="image/*" capture="user" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
    </dialog>
    <div className="drawer-profile-fields">
      <label>{tr('用户名')}<input required value={name} autoCapitalize="none" autoCorrect="off" placeholder={tr('请输入用户名')} onChange={e => setName(e.target.value)} />
        <small>{tr('用户名限 1–6 个字符，仅支持汉字、英文字母、数字和下划线。')}</small>
      </label>
      <div>{tr('邮箱')}<p>{person.email}</p></div>
    </div>
    {error && <p role="alert">{error}</p>}
    <button type="submit" className="drawer-primary" disabled={busy || !name.trim() || (name.trim() === person.name && !file)}>{tr('保存修改')}</button>
  </form>;
}
