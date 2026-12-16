import { t as tr } from '@/shared/i18n';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { openDatabaseAsync } from './driver';
import {
  displayName,
  profileSchema,
  prefsSchema,
  schemas,
  type Kind,
  type Profile,
  type LocalRecord,
} from './model';

let opening: Promise<SQLiteDatabase> | undefined;
const recoveryKey = 'ticktock_local_recovery_file';
async function open(name = 'ticktock-local.db') {
  const db = await openDatabaseAsync(name);
  await db.execAsync('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (version?.user_version === 3) return db;
  if (version?.user_version === 1 || version?.user_version === 2) {
    await db.withExclusiveTransactionAsync(async tx => {
      if (version.user_version === 1)
        await tx.execAsync('ALTER TABLE selection ADD COLUMN autoLocal INTEGER NOT NULL DEFAULT 0;');
      await tx.execAsync('CREATE TABLE profile_picker(slot INTEGER PRIMARY KEY CHECK(slot=1)); PRAGMA user_version=3;');
    });
    return db;
  }
  if (
    version?.user_version === 0 &&
    (await db.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'android_%' LIMIT 1",
    ))
  )
    throw Error(tr("发现未识别的旧档案，已保留原数据库"));
  if (version?.user_version !== 0) throw Error(tr("请升级 TickTock 后再打开此档案"));
  await db.withExclusiveTransactionAsync(async (tx) => {
    await tx.execAsync(`
 CREATE TABLE profile(id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL, prefs TEXT NOT NULL DEFAULT '{}');
 CREATE TABLE selection(slot INTEGER PRIMARY KEY CHECK(slot=1), profile TEXT NOT NULL REFERENCES profile(id), mode TEXT NOT NULL, autoLocal INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE record(profile TEXT NOT NULL REFERENCES profile(id),kind TEXT NOT NULL,id TEXT NOT NULL,revision TEXT NOT NULL,value TEXT,PRIMARY KEY(profile,kind,id));
 CREATE TABLE receipt(profile TEXT NOT NULL,account TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,revision TEXT NOT NULL,PRIMARY KEY(profile,account,kind,id));
 CREATE TABLE timer(profile TEXT PRIMARY KEY,state TEXT NOT NULL);
 CREATE TABLE profile_picker(slot INTEGER PRIMARY KEY CHECK(slot=1));
 PRAGMA user_version=3;`);
  });
  return db;
}
export function database() {
  return (opening ??= SecureStore.getItemAsync(recoveryKey)
    .then((name) => {
      if (name && !/^ticktock-recovery-[0-9a-f-]{36}\.db$/.test(name))
        throw Error(tr("无法读取本地档案索引"));
      return open(name ?? undefined);
    })
    .catch((err) => {
      opening = undefined;
      throw err;
    }));
}
let queue: Promise<unknown> = Promise.resolve();
export function write<T>(fn: (tx: SQLiteDatabase) => Promise<T>): Promise<T> {
  const job = queue.then(async () => {
    const db = await database();
    let result!: T;
    await db.withExclusiveTransactionAsync(async (tx) => {
      result = await fn(tx);
    });
    return result;
  });
  queue = job.catch(() => undefined);
  return job;
}
// Only called after the user chooses a backup and explicitly confirms database recovery.
export function recoverDatabase<T>(restore: (tx: SQLiteDatabase) => Promise<T>): Promise<T> {
  const job = queue.then(async () => {
    const name = 'ticktock-recovery-' + randomUUID() + '.db',
      db = await open(name);
    let result!: T;
    try {
      await db.withExclusiveTransactionAsync(async (tx) => {
        result = await restore(tx);
      });
      await SecureStore.setItemAsync(recoveryKey, name);
    } catch (error) {
      await db.closeAsync();
      throw error;
    }
    const previous = opening;
    opening = Promise.resolve(db);
    if (previous) void previous.then((old) => old.closeAsync()).catch(() => undefined);
    return result;
  });
  queue = job.catch(() => undefined);
  return job;
}
export async function selection(db?: SQLiteDatabase) {
  if (Platform.OS === 'web') return null;
  const conn = db ?? (await database());
  const p = await conn.getFirstAsync<Profile & { mode: string; autoLocal: number }>(
    'SELECT p.id,p.name,p.avatar,s.mode,s.autoLocal FROM selection s JOIN profile p ON s.profile=p.id WHERE slot=1',
  );
  if (!p && (await conn.getFirstAsync('SELECT id FROM profile LIMIT 1')))
    throw Error(tr("本地档案索引异常，请保留数据并恢复备份"));
  return p;
}
export const localProfileLimit = 5;
export const localProfileLimitMessage = () => tr("最多可创建 {0} 个本地用户", localProfileLimit);

export async function checkProfileCapacity(tx: SQLiteDatabase) {
  const row = await tx.getFirstAsync<{ count: number }>('SELECT count(*) AS count FROM profile');
  if (row && row.count >= localProfileLimit) throw Error(localProfileLimitMessage());
}

async function insertProfile(tx: SQLiteDatabase): Promise<Profile> {
  await checkProfileCapacity(tx);
  const id = randomUUID();
  const name = displayName(id);
  const avatar = `tt-avatar:${parseInt(id[2], 16) % 6}:${parseInt(id[3], 16) % 6}`;
  await tx.runAsync('INSERT INTO profile(id,name,avatar) VALUES(?,?,?)', id, name, avatar);
  await tx.runAsync("INSERT OR IGNORE INTO selection(slot,profile,mode) VALUES(1,?,'login')", id);
  return { id, name, avatar };
}

export function addLocalProfile() {
  return write(insertProfile);
}

export function localProfileChoices() {
  return write(async tx => {
    const last = await selection(tx);
    const firstVisit = await tx.runAsync('INSERT OR IGNORE INTO profile_picker(slot) VALUES(1)');
    const selected = last ?? (firstVisit.changes ? await insertProfile(tx) : null);
    return { profiles: await profiles(tx), selectedId: selected?.id ?? '', autoLocal: !!last?.autoLocal };
  });
}

export function deleteLocalProfile(id: string) {
  return write(async tx => {
    const last = await selection(tx);
    const remaining = (await profiles(tx)).filter(profile => profile.id !== id);
    if (last?.id === id) {
      if (remaining.length) {
        await tx.runAsync("UPDATE selection SET profile=?,mode='login',autoLocal=0 WHERE slot=1", remaining[0].id);
      } else {
        await tx.runAsync('DELETE FROM selection WHERE slot=1');
      }
    }
    await tx.runAsync('DELETE FROM record WHERE profile=?', id);
    await tx.runAsync('DELETE FROM receipt WHERE profile=?', id);
    await tx.runAsync('DELETE FROM timer WHERE profile=?', id);
    await tx.runAsync('DELETE FROM profile WHERE id=?', id);
    return { profiles: remaining, selectedId: (last?.id !== id ? last?.id : remaining[0]?.id) ?? '',
      autoLocal: last?.id !== id && !!last?.autoLocal };
  });
}

export function enterProfile(id?: string, autoLocal?: boolean) {
  return write(async (tx) => {
    const p = id
      ? await tx.getFirstAsync<Profile>('SELECT id,name,avatar FROM profile WHERE id=?', id)
      : await selection(tx);
    if (id && !p) throw Error(tr("找不到本地档案"));
    if (p) {
      const damaged = await tx.getFirstAsync(
        'SELECT id FROM record WHERE profile=? AND value IS NOT NULL AND NOT json_valid(value) LIMIT 1',
        p.id,
      );
      if (damaged) throw Error(tr("本地记录无法读取，原档案已保留，可从备份恢复"));
      await preferences(p.id, tx);
    }
    const profile = p ? profileSchema.parse(p) : await insertProfile(tx);
    const preference = autoLocal === undefined ? null : Number(autoLocal);
    await tx.runAsync(
      `INSERT INTO selection(slot,profile,mode,autoLocal) VALUES(1,?,'local',COALESCE(?,0))
       ON CONFLICT(slot) DO UPDATE SET profile=excluded.profile,mode='local',autoLocal=COALESCE(?,selection.autoLocal)`,
      profile.id, preference, preference,
    );
    return profile;
  });
}
export async function setMode(mode: 'login' | 'cloud' | 'pending') {
  if (Platform.OS !== 'web')
    await write((tx) => tx.runAsync('UPDATE selection SET mode=? WHERE slot=1', mode));
}
export async function profiles(db?: SQLiteDatabase) {
  return (db ?? await database()).getAllAsync<Profile>(
    'SELECT id,name,avatar FROM profile ORDER BY rowid',
  );
}
export async function renameProfile(p: Profile) {
  profileSchema.parse(p);
  await write((tx) =>
    tx.runAsync('UPDATE profile SET name=?,avatar=? WHERE id=?', p.name, p.avatar, p.id),
  );
}
export async function preferences(id: string, db?: SQLiteDatabase) {
  const row = await (db ?? (await database())).getFirstAsync<{ prefs: string }>(
    'SELECT prefs FROM profile WHERE id=?',
    id,
  );
  return prefsSchema.parse(JSON.parse(row?.prefs ?? '{}'));
}
export async function savePreference(
  id: string,
  key: keyof ReturnType<typeof prefsSchema.parse>,
  value: string,
) {
  await write(async (tx) => {
    const prefs = prefsSchema.parse({ ...(await preferences(id, tx)), [key]: value });
    await tx.runAsync('UPDATE profile SET prefs=? WHERE id=?', JSON.stringify(prefs), id);
  });
}
export async function records(
  db: SQLiteDatabase,
  profile: string,
  kind?: Kind,
): Promise<LocalRecord[]> {
  const rows = await db.getAllAsync<{
    kind: Kind;
    id: string;
    revision: string;
    value: string | null;
  }>(
    'SELECT kind,id,revision,value FROM record WHERE profile=?' +
      (kind ? ' AND kind=?' : '') +
      ' ORDER BY rowid DESC',
    kind ? [profile, kind] : [profile],
  );
  return rows.map((r) => ({ ...r, value: r.value === null ? null : JSON.parse(r.value) }));
}
export async function put(
  db: SQLiteDatabase,
  profile: string,
  kind: Kind,
  id: string,
  value: unknown,
  revision: string = randomUUID(),
) {
  const data = value === null ? null : schemas[kind].parse(value);
  await db.runAsync(
    'INSERT INTO record(profile,kind,id,revision,value) VALUES(?,?,?,?,?) ON CONFLICT(profile,kind,id) DO UPDATE SET revision=excluded.revision,value=excluded.value',
    profile,
    kind,
    id,
    revision,
    data === null ? null : JSON.stringify(data),
  );
  return data;
}
