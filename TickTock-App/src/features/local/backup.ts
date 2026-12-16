import { t as tr } from '@/shared/i18n';
import { Platform } from 'react-native';
import { StorageAccessFramework } from 'expo-file-system/legacy';
import * as Picker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import { backupSchema, pictures, type Backup, type Profile } from './model';
import { checkProfileCapacity, write, records, put, preferences, recoverDatabase } from './database';
import { readPhoto, savePhoto } from './media';
import { planImport, type ImportMode } from './backupPlan';
const maxBytes = 128 * 1024 * 1024;
export async function exportBackup(profile: Profile) {
  const snap = await write(async (db) => ({
    records: await records(db, profile.id),
    preferences: await preferences(profile.id, db),
    timer: JSON.parse(
      (
        await db.getFirstAsync<{ state: string }>(
          'SELECT state FROM timer WHERE profile=?',
          profile.id,
        )
      )?.state ?? 'null',
    ),
    profile: await db.getFirstAsync<Profile>(
      'SELECT id,name,avatar FROM profile WHERE id=?',
      profile.id,
    ),
  }));
  if (!snap.profile) throw Error(tr("本地档案不存在"));
  const images = [];
  let bytes = 0;
  for (const id of pictures(snap.profile, snap.records)) {
    const pic = await readPhoto(id);
    bytes += pic.base64.length;
    if (bytes > maxBytes) throw Error(tr("备份超过 128 MB"));
    images.push(pic);
  }
  return writeBackup({ format: 'TickTock', version: 1, exportedAt: new Date().toISOString(), ...snap, profile: snap.profile, images });
}

function externalStoragePath(uri: string) {
  const match = /^content:\/\/com\.android\.externalstorage\.documents\/.*\/document\/([^/]+)$/.exec(uri);
  if (!match) return null;
  const doc = decodeURIComponent(match[1]);
  const separator = doc.indexOf(':');
  if (separator < 0) return null;
  const volume = doc.slice(0, separator), path = doc.slice(separator + 1);
  if (volume === 'primary') return '/storage/emulated/0/' + path;
  return /^[0-9a-f]{4}-[0-9a-f]{4}$/i.test(volume) ? '/storage/' + volume + '/' + path : null;
}

export async function writeBackup(backup: Backup): Promise<string | undefined> {
  const name = 'TickTock-' + backup.profile.id + '-' + Date.now() + '.json';
  const file = new File(Platform.OS === 'ios' ? Paths.document : Paths.cache, name);
  let keep = false;
  try {
    file.write(JSON.stringify(backup));
    if (file.size > maxBytes) throw Error(tr("备份超过 128 MB"));
    if (Platform.OS === 'android') {
      const access = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!access.granted) return;
      const output = await StorageAccessFramework.createFileAsync(
        access.directoryUri,
        file.name.replace(/\.json$/, ''),
        'application/json',
      );
      await StorageAccessFramework.writeAsStringAsync(output, await file.text());
      const path = externalStoragePath(output);
      if (path) return path;
      // Some providers expose only opaque document IDs. Keep a real local copy for the path hint.
      const copy = new File(Paths.document, name);
      file.copy(copy);
      return decodeURIComponent(copy.uri.replace(/^file:\/\//, ''));
    }
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      UTI: 'public.json',
      dialogTitle: tr("保存 TickTock 备份"),
    });
    keep = true;
    return decodeURIComponent(file.uri.replace(/^file:\/\//, ''));
  } finally {
    if (!keep && file.exists) file.delete();
  }
}
export async function pickBackup() {
  const result = await Picker.getDocumentAsync({
    type: ['application/json', 'text/plain', 'application/octet-stream'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const file = new File(result.assets[0].uri);
  try {
    if (file.size > maxBytes) throw Error(tr("备份超过 128 MB"));
    const raw = await file.text();
    try {
      return backupSchema.parse(JSON.parse(raw));
    } catch {
      throw Error(tr("文件损坏或备份版本不受支持，尚未导入任何数据"));
    }
  } finally {
    if (file.exists) file.delete();
  }
}
export function validateBackup(b: Backup) {
  const needed = new Set(pictures(b.profile, b.records)),
    keys = new Set<string>();
  for (const r of b.records) {
    const key = r.kind + '/' + r.id;
    if (keys.has(key)) throw Error(tr("备份含重复记录"));
    keys.add(key);
  }
  const groups = new Set(b.records.filter((r) => r.kind === 'groups' && r.value).map((r) => r.id));
  for (const r of b.records)
    if (r.kind === 'tasks' && typeof r.value?.groupId === 'string' && !groups.has(r.value.groupId))
      throw Error(tr("备份中的任务分组不完整"));
  const images = new Set(b.images.map((p) => p.id));
  if (
    images.size !== b.images.length ||
    images.size !== needed.size ||
    [...needed].some((id) => !images.has(id))
  )
    throw Error(tr("备份附件不完整"));
}

export async function importLocalRecords(b: Backup, profile: string, mode: ImportMode) {
  validateBackup(b);
  for (const pic of b.images) await savePhoto(pic);
  return write(async db => {
    if ((await db.getFirstAsync<{ profile: string; mode: string }>('SELECT profile,mode FROM selection WHERE slot=1 AND mode=?', 'local'))?.profile !== profile)
      throw Error(tr("本地档案已切换，请重新选择备份"));
    const plan = planImport(b.records, await records(db, profile), mode);
    for (const r of plan.records) await put(db, profile, r.kind, r.id, r.value, r.revision);
    return { added: plan.added, updated: plan.updated };
  });
}

export async function importBackup(b: Backup, recovery = false) {
  validateBackup(b);
  // Immutable content-addressed files can be staged before the transaction. They are never referenced on failure.
  for (const pic of b.images) await savePhoto(pic);
  return (recovery ? recoverDatabase : write)(async (db) => {
    const current = await db.getFirstAsync<Profile>(
      'SELECT id,name,avatar FROM profile WHERE id=?',
      b.profile.id,
    );
    if (!current) {
      await checkProfileCapacity(db);
      await db.runAsync(
        'INSERT INTO profile(id,name,avatar,prefs) VALUES(?,?,?,?)',
        b.profile.id,
        b.profile.name,
        b.profile.avatar,
        JSON.stringify(b.preferences),
      );
    }
    const existing = new Map(
      (await records(db, b.profile.id)).map((r) => [r.kind + '/' + r.id, r]),
    );
    const conflicts: string[] = [];
    let added = 0;
    for (const r of b.records) {
      const old = existing.get(r.kind + '/' + r.id);
      if (old) {
        if (JSON.stringify(old.value) !== JSON.stringify(r.value))
          conflicts.push(String(old.value?.title ?? old.value?.name ?? r.value?.title ?? r.id));
        continue;
      }
      let value = r.value;
      if (
        r.kind === 'tasks' &&
        value?.groupId &&
        existing.get('groups/' + value.groupId)?.value === null
      ) {
        value = { ...value, groupId: null };
        conflicts.push(String(value.title) + tr("（本机已删除原分组，保存为未分组）"));
      }
      await put(db, b.profile.id, r.kind, r.id, value, r.revision);
      added++;
    }
    if (
      !current &&
      b.timer &&
      !b.records.some((r) => r.kind === 'focus-sessions' && r.id === b.timer?.id)
    )
      await db.runAsync(
        'INSERT OR IGNORE INTO timer VALUES(?,?)',
        b.profile.id,
        JSON.stringify(b.timer),
      );
    await db.runAsync('INSERT OR IGNORE INTO selection(slot,profile,mode) VALUES(1,?,?)', b.profile.id, 'login');
    return { added, conflicts };
  });
}
