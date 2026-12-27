import type { ReactNode } from 'react';
import type { Priority } from '@/shared/types';
import type { Draft } from './commands';

export type SavedOperation = {
  title: string;
  groupId?: string;
  date?: string;
  time?: string;
  priority?: Priority;
  draft?: Draft;
};

// Saving, dismissing and moving to a full editor are distinct events.
export type BatchEditor = {
  header: (busy: boolean) => ReactNode;
  canSave: () => boolean;
  onSaved: (result: SavedOperation) => void;
  requireGroup?: boolean;
  groupId?: string;
};
