import { t as tr } from '@/shared/i18n';
import type { SQLiteDatabase } from 'expo-sqlite';
export async function openDatabaseAsync(_name: string): Promise<SQLiteDatabase> {
  throw Error(tr("本地模式适用于安卓和 iOS"));
}
