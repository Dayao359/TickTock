import { scopedAccount } from '@/shared/config/server';

export let localProfileId: string | null = null;
export let workspaceGeneration = 0;
export function selectWorkspace(id: string | null) {
  localProfileId = id;
  workspaceGeneration++;
}

export function taskReminderOwner(localId: string | null, accountId?: string | null) {
  return localId ?? (accountId ? 'account.' + scopedAccount(accountId) : null);
}
