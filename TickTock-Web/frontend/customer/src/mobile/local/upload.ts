import { accountKey } from '../../../../endpoints';
import { apiClient } from '../../api/client';
import { kinds, taskSchema } from './model';
import { changeArchive, readArchive } from './storage';

export async function uploadProfile(profile: string, user: { id: string; email: string }, report: (s: string) => void) {
  const owner = accountKey(user.id);
  const a = await readArchive(profile);
  const receipts = a.receipts[owner] || {};
  const pending = a.records
    .filter((r) => receipts[r.kind + '/' + r.id] !== r.revision)
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
  const images = new Set<string>();
  for (const [i, row] of pending.entries()) {
    report('正在上传 ' + (i + 1) + ' / ' + pending.length);
    const identity = { account: user.email, accountId: user.id };
    if (row.kind === 'tasks' && row.value)
      for (const id of taskSchema.parse(row.value).attachments) {
        if (images.has(id)) continue;
        const photo = a.images.find((p) => p.id === id);
        if (!photo) throw Error('备份缺少附件，请先恢复图片');
        await apiClient.put('/local-sync/images/' + id.slice(9), {
          ...identity,
          mime: photo.mime,
          base64: photo.base64,
        });
        images.add(id);
      }
    const packet = { ...row, ...identity, profile, previous: receipts[row.kind + '/' + row.id] ?? null };
    let resolution: { choice: string; digest: string } | undefined;
    let missingGroup: { choice: string } | undefined;
    for (;;) {
      let reply;
      try {
        reply = (await apiClient.post('/local-sync/record', { ...packet, resolution, missingGroup })).data;
      } catch (error) {
        if (
          !missingGroup &&
          (error as any).response?.data?.error?.code === 'SYNC_GROUP_MISSING' &&
          window.confirm('云端已删除原清单。将此任务保存到未分组？')
        ) {
          missingGroup = { choice: 'ungroup' };
          continue;
        }
        throw error;
      }
      if (reply.status === 'saved') break;
      if (reply.status !== 'conflict') throw Error('服务器未确认保存，可以重试');
      const label = String(row.value?.title ?? row.value?.name ?? row.value?.label ?? row.id);
      const choice = window.prompt('「' + label + '」两端都有修改。输入 1 保留云端，2 使用本地，取消可暂停。');
      if (choice !== '1' && choice !== '2') throw Error('已暂停，下次可继续上传');
      resolution = { choice: choice === '1' ? 'cloud' : 'local', digest: reply.digest };
    }
    await changeArchive(profile, (current) => {
      (current.receipts[owner] ??= {})[row.kind + '/' + row.id] = row.revision;
    });
  }
  return pending.length;
}
