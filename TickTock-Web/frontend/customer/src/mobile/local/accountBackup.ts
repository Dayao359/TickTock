import { apiClient } from '../../api/client';
import { backupSchema, pictures, type Backup, type LocalRecord, type Profile } from './model';
import { planImport, type ImportMode } from './backupPlan';
import { readBackupFile } from './storage';

import { readPicture } from './photos';

const endpoint = '/local-sync/backup';
async function snapshot(id: string) {
  const { data } = await apiClient.get(endpoint, { timeout: 90000 });
  if (data.accountId !== id) throw Error('登录账号已变化，请重新打开设置');
  return data as { records: LocalRecord[]; profile: Profile; stamp: string };
}
export async function accountBackup(id: string): Promise<Backup> {
  const state = await snapshot(id),
    images: Backup['images'] = [];
  let size = 0;
  for (const key of pictures(state.profile, state.records)) {
    const blob = (await apiClient.get('/local-sync/images/' + key.slice(9), {
      responseType: 'blob',
    })) as unknown as Blob;
    const photo = await readPicture(blob);
    if (photo.id !== key) throw Error('备份图片校验失败');
    size += photo.base64.length;
    if (size > 128 * 1024 * 1024) throw Error('备份超过 128 MB');
    images.push(photo);
  }
  return backupSchema.parse({
    format: 'TickTock',
    version: 1,
    exportedAt: new Date().toISOString(),
    records: state.records,
    profile: state.profile,
    images,
    preferences: {},
  });
}
export async function importAccount(source: File | Backup, user: { id: string; email: string }, mode: ImportMode) {
  const b = source instanceof File ? await readBackupFile(source) : source,
    current = await snapshot(user.id);
  const plan = planImport(b.records, current.records, mode);
  const needed = new Set(pictures(null, plan.records));
  for (const pic of b.images.filter((i) => needed.has(i.id))) {
    await apiClient.put(
      '/local-sync/images/' + pic.id.slice(9),
      { accountId: user.id, account: user.email, mime: pic.mime, base64: pic.base64 },
      { timeout: 90000 },
    );
  }
  await apiClient.post(
    endpoint,
    { accountId: user.id, requestId: crypto.randomUUID(), stamp: current.stamp, records: plan.records },
    { timeout: 150000 },
  );
  return plan;
}
