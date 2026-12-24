import { t as tr } from '@/shared/i18n';
import { isAxiosError } from 'axios';
import { randomUUID } from 'expo-crypto';
import { scopedAccount } from '@/shared/config/server';
import { workspaceGeneration } from './context';
import { apiClient } from '@/shared/api/client';
import { assertSchedulesSupported } from '@/features/tasks/api/workCalendar';
import type { ApiResponse } from '@/shared/api/types';
import { records, put, write } from './database';
import { kinds, taskSchema, type LocalRecord } from './model';
import { readPhoto } from './media';
import { storedHabit } from './habitProgress';

export type Resolution = 'cloud' | 'local' | 'cancel';
export type MissingGroupChoice = 'ungroup' | 'restore' | 'cancel';
type GroupResolution =
  | { choice: 'ungroup' }
  | { choice: 'restore'; group: Record<string, unknown>; revision: string };
type Reply =
  | { status: 'saved' }
  | { status: 'conflict'; digest: string; cloud: Record<string, unknown> | null };
export async function syncLocal(
  profile: string,
  account: string,
  accountId: string,
  conflict: (row: LocalRecord, cloud: Record<string, unknown> | null) => Promise<Resolution>,
  progress: (s: string) => void,
  chooseMissingGroup: (task: LocalRecord, group?: LocalRecord) => Promise<MissingGroupChoice>,
) {
  const epoch = workspaceGeneration;
  const receiptAccount = scopedAccount(accountId);
  function checkWorkspace() {
    if (workspaceGeneration !== epoch) throw Error(tr("工作区已切换，同步已暂停"));
  }
  async function send<T>(request: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      checkWorkspace();
      try {
        return await request();
      } catch (error) {
        if (attempt >= 3 || !isAxiosError(error) || error.response?.status !== 429) throw error;
        const seconds = Math.max(
          1,
          Math.min(65, Number(error.response.headers['retry-after']) || 60),
        );
        progress(tr("服务器繁忙，") + seconds + tr(" 秒后继续"));
        await new Promise((done) => setTimeout(done, seconds * 1000));
      }
    }
  }
  const { all, receipts } = await write(async (db) => {
    const all = await records(db, profile);
    // Repair legacy progress before comparing upload receipts, even if the card was never opened.
    for (const row of all) {
      if (row.kind !== 'habits' || !row.value?.completedAt || !row.value.claimedAt) continue;
      const habit = storedHabit(row.value);
      if (!habit.completedAt) {
        const revision = randomUUID();
        await put(db, profile, 'habits', row.id, habit, revision);
        row.value = habit;
        row.revision = revision;
      }
    }
    const receipts = await db.getAllAsync<{ kind: string; id: string; revision: string }>(
      'SELECT kind,id,revision FROM receipt WHERE profile=? AND account=?',
      [profile, receiptAccount],
    );
    return { all, receipts };
  });
  const previous = new Map(receipts.map((r) => [r.kind + '/' + r.id, r.revision]));
  const pending = all
    .filter((r) => previous.get(r.kind + '/' + r.id) !== r.revision)
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
  await assertSchedulesSupported(pending);
  const uploaded = new Set<string>();
  for (const [i, row] of pending.entries()) {
    progress(tr("正在同步 {0} / {1}", i + 1, pending.length));
    if (row.kind === 'tasks' && row.value)
      for (const id of taskSchema.parse(row.value).attachments) {
        if (uploaded.has(id)) continue;
        const image = await readPhoto(id);
        await send(() =>
          apiClient.put('/local-sync/images/' + id.slice(9), {
            account,
            accountId,
            mime: image.mime,
            base64: image.base64,
          }),
        );
        uploaded.add(id);
      }
    const packet = {
      ...row,
      profile,
      account,
      accountId,
      previous: previous.get(row.kind + '/' + row.id) ?? null,
    };
    let resolution: { choice: 'cloud' | 'local'; digest: string } | undefined;
    let missingGroup: GroupResolution | undefined;
    for (;;) {
      let result: Reply;
      try {
        result = (
          await send(() =>
            apiClient.post<ApiResponse<Reply>>('/local-sync/record', {
              ...packet,
              resolution,
              missingGroup,
            }),
          )
        ).data;
      } catch (error) {
        if (
          missingGroup ||
          row.kind !== 'tasks' ||
          !isAxiosError(error) ||
          error.response?.status !== 409 ||
          error.response.data?.error?.code !== 'SYNC_GROUP_MISSING'
        )
          throw error;
        checkWorkspace();
        const group = all.find(
          (r) => r.kind === 'groups' && r.id === row.value?.groupId && r.value,
        );
        const choice = await chooseMissingGroup(row, group);
        if (choice === 'cancel') throw Error(tr("同步已暂停，可以稍后继续"));
        if (choice === 'restore') {
          if (!group?.value) throw Error(tr("本地清单不存在"));
          missingGroup = { choice, group: group.value, revision: group.revision };
        } else {
          missingGroup = { choice };
        }
        continue;
      }
      if (result.status === 'saved') break;
      checkWorkspace();
      const choice = await conflict(row, result.cloud);
      if (choice === 'cancel') throw Error(tr("同步已暂停，可以稍后继续"));
      resolution = { choice, digest: result.digest };
    }
    await write((tx) =>
      tx.runAsync(
        'INSERT INTO receipt VALUES(?,?,?,?,?) ON CONFLICT(profile,account,kind,id) DO UPDATE SET revision=excluded.revision',
        profile,
        receiptAccount,
        row.kind,
        row.id,
        row.revision,
      ),
    );
  }
  checkWorkspace();
  return pending.length;
}
