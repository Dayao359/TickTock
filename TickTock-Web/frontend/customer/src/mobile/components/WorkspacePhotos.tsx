import { tr } from '../language';
import { useEffect, useRef, useState } from 'react';
import { apiClient } from '../../api/client';
import { useWorkspace } from '../workspace';
import { useAuth } from '../../store/AuthStore';
import { useTaskStore } from '../../store/TaskStore';
import { changeArchive, readArchive } from '../local/storage';
import { readPicture } from '../local/photos';
import drawerAvatars from './drawer-avatars.svg?url';

export async function storePhoto(file: File, profile: string | undefined, user: { email: string; id: string } | null) {
  const pic = await readPicture(file);
  if (profile)
    await changeArchive(profile, (a) => {
      if (!a.images.some((i) => i.id === pic.id)) a.images.push(pic);
    });
  else {
    if (!user?.id) throw Error('请先登录账号');
    await apiClient.put(
      '/local-sync/images/' + pic.id.slice(9),
      { account: user.email, accountId: user.id, mime: pic.mime, base64: pic.base64 },
      { timeout: 90000 },
    );
  }
  return pic.id;
}
export function WorkspacePicture({ id, label, androidAvatar = false }: { id: string; label: string; androidAvatar?: boolean }) {
  const { profileId } = useWorkspace();
  const [loaded, setLoaded] = useState<{ id: string; profileId?: string; url: string }>();
  const url = loaded?.id === id && loaded?.profileId === profileId ? loaded.url : undefined;
  useEffect(() => {
    function setUrl(value: string) { setLoaded({ id, profileId, url: value }); }
    if (!id?.startsWith('tt-image:')) return;
    let live = true,
      objectUrl = '';
    async function load() {
      if (profileId) {
        const p = (await readArchive(profileId)).images.find((p) => p.id === id);
        if (p && live) setUrl('data:' + p.mime + ';base64,' + p.base64);
      } else {
        const b = (await apiClient.get('/local-sync/images/' + id.slice(9), {
          responseType: 'blob',
        })) as unknown as Blob;
        if (live) {
          objectUrl = URL.createObjectURL(b);
          setUrl(objectUrl);
        }
      }
    }
    void load().catch(() => {});
    return () => {
      live = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, profileId]);
  if (id?.startsWith('tt-avatar:')) {
    const [, a, b] = id.split(':');
    return (
      <span
        aria-label={label}
        role="img"
        style={{ background: ['#dbeafe', '#dcfce7', '#fce7f3', '#ede9fe', '#ffedd5', '#cffafe'][Number(a)] }}
        className="grid h-12 w-12 place-items-center rounded-2xl text-2xl"
      >
        {androidAvatar
          ? <svg width="34" height="34" aria-hidden="true"><use href={drawerAvatars + '#avatar-' + b} width="100%" height="100%" /></svg>
          : ['🌱', '🌙', '🌻', '🍁', '🐳', '🐦'][Number(b)]}
      </span>
    );
  }
  return url ? <img src={url} alt={label} className="h-16 w-16 rounded-xl object-cover" /> : null;
}
export function TaskPhotos({ id }: { id: string }) {
  const { profileId } = useWorkspace(),
    { user } = useAuth(),
    { tasks, updateTask } = useTaskStore();
  const task = tasks.find((t) => t.id === id);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const pick = useRef<HTMLInputElement>(null);
  const attachments = task?.attachments || [];
  if (!task) return null;
  return (
    <div className="border-t border-gray-100 bg-surface px-4 py-2">
      <div className="flex flex-wrap items-center gap-2">
        {attachments.map((uri, index) => (
          <div key={uri} className="relative">
            <WorkspacePicture id={uri} label={'任务图片 ' + (index + 1)} />
            <button
              className="absolute right-0 top-0 rounded-full bg-white px-1 text-xs text-red-600"
              aria-label={'移除图片 ' + (index + 1)}
              onClick={() => updateTask(id, { attachments: attachments.filter((a) => a !== uri) })}
            >
              ×
            </button>
          </div>
        ))}
        <button
          disabled={busy || attachments.length >= 100}
          onClick={() => pick.current?.click()}
          className="mobile-secondary"
        >
          {busy ? tr('正在保存…') : tr('添加图片')}
        </button>
        <input
          ref={pick}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/gif,image/webp,image/heic"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            setBusy(true);
            try {
              const uri = await storePhoto(f, profileId, user);
              if (!attachments.includes(uri)) await updateTask(id, { attachments: [...attachments, uri] });
              setError('');
            } catch {
              setError('图片未保存，请检查图片格式、大小和网络后重试');
            } finally {
              setBusy(false);
            }
          }}
        />
      </div>
      {error && <p role="status">{error}</p>}
    </div>
  );
}
