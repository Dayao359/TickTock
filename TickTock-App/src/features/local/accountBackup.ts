import { t as tr } from '@/shared/i18n';
import { fromByteArray } from 'base64-js';
import { randomUUID } from 'expo-crypto';
import { workspaceGeneration } from './context';
import { apiClient } from '@/shared/api/client';
import { assertSchedulesSupported } from '@/features/tasks/api/workCalendar';
import type { ApiResponse } from '@/shared/api/types';
import { backupSchema, pictures, type Backup, type LocalRecord, type Profile } from './model';
import { planImport, type ImportMode } from './backupPlan';
import { validateBackup, writeBackup } from './backup';
import { imageType, photoDigest } from './media';

type Snapshot = { accountId: string; profile: Profile; stamp: string; records: LocalRecord[] };
const endpoint = '/local-sync/backup';
async function snapshot(accountId: string) {
  const { data } = await apiClient.get<ApiResponse<Snapshot>>(endpoint, { timeout: 90000 });
  if (data.accountId !== accountId) throw Error(tr("登录账号已变化，请重新打开备份菜单"));
  return data;
}
function sameWorkspace(generation: number) {
  if (generation !== workspaceGeneration) throw Error(tr("工作区已切换"));
}
export async function exportAccount(accountId: string) {
  const generation = workspaceGeneration;
  const current = await snapshot(accountId);
  const images: Backup['images'] = [];
  let size = 0;
  for (const id of pictures(current.profile, current.records)) {
    sameWorkspace(generation);
    const bytes = await apiClient.get<ArrayBuffer>('/local-sync/images/' + id.slice(9), { responseType: 'arraybuffer' });
    const base64 = fromByteArray(new Uint8Array(bytes));
    if ((await photoDigest(base64)) !== id) throw Error(tr("备份图片校验失败"));
    size += base64.length;
    if (size > 128 * 1024 * 1024) throw Error(tr("备份超过 128 MB"));
    images.push({ id, mime: imageType(base64), base64 });
  }
  sameWorkspace(generation);
  return writeBackup(backupSchema.parse({ format: 'TickTock', version: 1, exportedAt: new Date().toISOString(),
    profile: current.profile, records: current.records, preferences: {}, images }));
}
export async function importAccount(backup: Backup, accountId: string, email: string, mode: ImportMode) {
  const generation = workspaceGeneration;
  validateBackup(backup);
  const current = await snapshot(accountId);
  const plan = planImport(backup.records, current.records, mode);
  await assertSchedulesSupported(plan.records);
  const needed = new Set(pictures(null, plan.records));
  for (const pic of backup.images) {
    if (!needed.has(pic.id)) continue;
    sameWorkspace(generation);
    await apiClient.put('/local-sync/images/' + pic.id.slice(9), {
      accountId, account: email, mime: pic.mime, base64: pic.base64,
    }, { timeout: 90000 });
  }
  sameWorkspace(generation);
  await apiClient.post(endpoint, { accountId, requestId: randomUUID(), stamp: current.stamp, records: plan.records }, { timeout: 150000 });
  return { added: plan.added, updated: plan.updated };
}
