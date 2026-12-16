import { createContext, type RefObject } from 'react';
import { localProfileChoices } from './database';

export type LocalUsersEntry =
  | { choices: Awaited<ReturnType<typeof localProfileChoices>>; error?: never }
  | { choices?: never; error: string };

export const LocalUsersEntryContext = createContext<RefObject<LocalUsersEntry | null> | null>(null);

export async function readLocalUsersEntry(): Promise<LocalUsersEntry> {
  try {
    return { choices: await localProfileChoices() };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
