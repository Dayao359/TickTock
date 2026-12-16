import { pictureId, pictureType } from './photos';
import { planImport, type ImportMode } from './backupPlan';
import { backupSchema, displayName, pictures, type Backup, type LocalRecord } from './model';

type Archive = Backup & { receipts: Record<string, Record<string, string>> };
let opening: Promise<IDBDatabase> | undefined;
function open() {
  if (!opening)
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('TickTock-mobile', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('profiles', { keyPath: 'profile.id' });
        request.result.createObjectStore('settings');
      };
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close();
          opening = undefined;
        };
        resolve(request.result);
      };
      request.onerror = () => {
        opening = undefined;
        reject(request.error);
      };
    });
  return opening;
}

// Run reads and the dependent write in the same IndexedDB transaction, including across tabs.
async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction, done: (value: T) => void) => void,
) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result: T;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || Error('本机存储操作失败，原数据已保留'));
    work(tx, (value) => {
      result = value;
    });
  });
}
function newArchive(): Archive {
  const id = crypto.randomUUID();
  return {
    format: 'TickTock',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: {
      id,
      name: displayName(id),
      avatar: 'tt-avatar:' + (parseInt(id[2], 16) % 6) + ':' + (parseInt(id[3], 16) % 6),
    },
    records: [],
    preferences: {},
    images: [],
    receipts: {},
  };
}
export function enterLocal() {
  return transaction<string>(['profiles', 'settings'], 'readwrite', (tx, done) => {
    const settings = tx.objectStore('settings');
    const last = settings.get('active');
    last.onsuccess = () => {
      if (last.result) {
        done(last.result);
        return;
      }
      if (last.result === '') {
        // The picker has been used and its last profile was explicitly removed.
        const first = tx.objectStore('profiles').openKeyCursor();
        first.onsuccess = () => {
          const id = String(first.result?.key ?? '');
          if (id) settings.put(id, 'active');
          done(id);
        };
        return;
      }
      const archive = newArchive();
      tx.objectStore('profiles').add(archive);
      settings.put(archive.profile.id, 'active');
      done(archive.profile.id);
    };
  });
}
export function readArchive(id: string) {
  return transaction<Archive>(['profiles'], 'readonly', (tx, done) => {
    const req = tx.objectStore('profiles').get(id);
    req.onsuccess = () => {
      if (req.result) done(req.result);
      else tx.abort();
    };
  });
}
export async function changeArchive<T>(id: string, fn: (a: Archive) => T, requireActive = false) {
  let reason: unknown;
  try {
    return await transaction<T>(requireActive ? ['profiles', 'settings'] : ['profiles'], 'readwrite', (tx, done) => {
      if (requireActive) {
        const active = tx.objectStore('settings').get('active');
        active.onsuccess = () => {
          if (active.result !== id) {
            reason = Error('本地档案已切换，请重新选择备份');
            tx.abort();
          }
        };
      }
      const store = tx.objectStore('profiles'),
        req = store.get(id);
      req.onsuccess = () => {
        try {
          if (!req.result) throw Error('本地用户不存在');
          const result = fn(req.result);
          store.put(req.result);
          done(result);
        } catch (err) {
          reason = err;
          tx.abort();
        }
      };
    });
  } catch (err) {
    throw reason || err;
  }
}
export async function createProfile(backup?: Backup) {
  let full = false;
  try {
    return await transaction<string>(['profiles'], 'readwrite', (tx, done) => {
      const store = tx.objectStore('profiles'),
        count = store.count();
      count.onsuccess = () => {
        if (count.result >= 5) {
          full = true;
          tx.abort();
          return;
        }
        // Restore validated data under a fresh identity, even when the source profile still exists.
        const a = backup
          ? { ...backup, profile: { ...backup.profile, id: crypto.randomUUID() }, receipts: {} }
          : newArchive();
        store.add(a);
        done(a.profile.id);
      };
    });
  } catch (err) {
    if (full) throw Error('最多可创建 5 个本地用户');
    throw err;
  }
}
export function listProfiles() {
  return transaction<Backup['profile'][]>(['profiles'], 'readonly', (tx, done) => {
    const profiles: Backup['profile'][] = [];
    const req = tx.objectStore('profiles').openCursor();
    req.onsuccess = () => {
      if (!req.result) return done(profiles);
      profiles.push(req.result.value.profile);
      req.result.continue();
    };
  });
}
export async function selectProfile(id: string) {
  await transaction<void>(['profiles','settings'], 'readwrite', (tx, done) => {
    const profile = tx.objectStore('profiles').getKey(id);
    profile.onsuccess = () => {
      if (!profile.result) { tx.abort(); return; }
      tx.objectStore('settings').put(id, 'active');
      done();
    };
  });
}
export function deleteProfile(id: string) {
  return transaction<{ active: string; removedActive: boolean }>(['profiles', 'settings'], 'readwrite', (tx, done) => {
    const profiles = tx.objectStore('profiles');
    const settings = tx.objectStore('settings');
    profiles.delete(id);
    const last = settings.get('active');
    last.onsuccess = () => {
      if (last.result && last.result !== id) {
        done({active: last.result, removedActive: false});
        return;
      }
      const first = profiles.openKeyCursor();
      first.onsuccess = () => {
        const active = String(first.result?.key ?? '');
        settings.put(active, 'active');
        done({active, removedActive: last.result === id});
      };
    };
  });
}
export function portableBackup(a: Archive): Backup {
  const { receipts: _receipts, ...backup } = a;
  const needed = new Set(pictures(backup.profile, backup.records));
  return {
    ...backup,
    images: backup.images.filter((image) => needed.has(image.id)),
    exportedAt: new Date().toISOString(),
  };
}
export async function readBackupFile(file: File) {
  if (file.size > 128 * 1024 * 1024) throw Error('备份超过 128 MB');
  const parsed = backupSchema.safeParse(JSON.parse(await file.text()));
  if (!parsed.success) throw Error('文件格式与 TickTock v1 备份不符');
  const b = parsed.data;
  const needed = new Set(pictures(b.profile, b.records));
  const groups = new Set(b.records.filter((r) => r.kind === 'groups' && r.value).map((r) => r.id));
  if (
    new Set(b.records.map((r) => r.kind + '/' + r.id)).size !== b.records.length ||
    b.records.some((r) => r.kind === 'tasks' && r.value?.groupId && !groups.has(String(r.value.groupId)))
  )
    throw Error('备份包含重复记录或缺少清单');
  for (const image of b.images) {
    if (image.base64.length > 12 * 1024 * 1024 || !needed.delete(image.id)) throw Error('备份图片无效');
    if (pictureType(image.base64) !== image.mime || (await pictureId(image.base64)) !== image.id)
      throw Error('备份图片校验失败');
  }
  if (needed.size) throw Error('备份缺少图片');
  return b;
}
export async function importFile(file: File) {
  const b = await readBackupFile(file);
  return transaction<{ added: number; kept: number }>(['profiles'], 'readwrite', (tx, done) => {
    const store = tx.objectStore('profiles'),
      req = store.get(b.profile.id);
    req.onsuccess = () => {
      const current: Archive | undefined = req.result;
      if (!current) {
        store.add({ ...b, receipts: {} });
        done({ added: b.records.length, kept: 0 });
        return;
      }
      const keys = new Set(current.records.map((r) => r.kind + '/' + r.id));
      const extra = b.records.filter((r) => !keys.has(r.kind + '/' + r.id));
      const deletedGroups = new Set(current.records.filter((r) => r.kind === 'groups' && !r.value).map((r) => r.id));
      for (const r of extra) {
        if (r.kind === 'tasks' && r.value && deletedGroups.has(String(r.value.groupId))) {
          r.value.groupId = null;
          r.revision = crypto.randomUUID();
        }
      }
      current.records.push(...extra);
      const existing = new Set(current.images.map((i) => i.id));
      current.images.push(...b.images.filter((i) => !existing.has(i.id)));
      store.put(current);
      done({ added: extra.length, kept: b.records.length - extra.length });
    };
  });
}
export function importLocalRecords(backup: Backup, target: string, mode: ImportMode) {
  return changeArchive(target, archive => {
    const plan = planImport(backup.records, archive.records, mode);
    const rows = new Map(archive.records.map(r => [r.kind + '/' + r.id, r]));
    for (const row of plan.records) rows.set(row.kind + '/' + row.id, row);
    archive.records = [...rows.values()];
    const needed = new Set(pictures(null, plan.records));
    for (const image of archive.images) needed.delete(image.id);
    archive.images.push(...backup.images.filter(image => needed.has(image.id)));
    return { added: plan.added, updated: plan.updated };
  }, true);
}
export function saveRecord(a: Backup, kind: LocalRecord['kind'], id: string, value: LocalRecord['value']) {
  const record = { kind, id, value, revision: crypto.randomUUID() };
  const index = a.records.findIndex((r) => r.kind === kind && r.id === id);
  if (index < 0) a.records.push(record);
  else a.records[index] = record;
}
