import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { z } from 'zod';
import { AiError } from './sandbox';

const savedSchema = z.object({
  provider: z.object({ base: z.string(), model: z.string(), key: z.string() }).strict().optional(),
  enabled: z.boolean(),
  disabled: z.object({
    task: z.boolean().optional(), list: z.boolean().optional(), focus: z.boolean().optional(),
    habit: z.boolean().optional(), countdown: z.boolean().optional(),
  }).strict(),
}).strict();
export type Saved = z.infer<typeof savedSchema>;
const options = { keychainService: 'TickTock.AI.v1' };
const storageKey = (owner: string) => 'ai.v1.' + Array.from(owner, x => x.codePointAt(0)!.toString(16)).join('.');
const storageError = '无法读写安全存储，请稍后重试。';

export async function readSaved(owner: string): Promise<Saved> {
  if (!owner) throw new AiError('请先选择用户。');
  if (Platform.OS === 'web') return { enabled: false, disabled: {} };
  try {
    const raw = await SecureStore.getItemAsync(storageKey(owner), options);
    return raw ? savedSchema.parse(JSON.parse(raw)) : { enabled: false, disabled: {} };
  } catch { throw new AiError(storageError); }
}

export async function writeSaved(owner: string, data: Saved) {
  if (!owner || Platform.OS === 'web') throw new AiError(storageError);
  try {
    await SecureStore.setItemAsync(storageKey(owner), JSON.stringify(savedSchema.parse(data)), options);
  } catch { throw new AiError(storageError); }
}

export async function clearLocalAi(id: string) {
  if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(storageKey('local.' + id), options);
}
