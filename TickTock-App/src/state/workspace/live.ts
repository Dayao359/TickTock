import { workspaceGeneration } from '@/features/local/context';

const scopes = ['tasks', 'groups', 'notifications', 'habits', 'countdown-events', 'focus-sessions', 'profile', 'all'] as const;
export type ChangeScope = (typeof scopes)[number];
export function changeScope(value: unknown): ChangeScope {
  return scopes.find(scope => scope === value) ?? 'all';
}

// Screen-owned data is refreshed only while the screen is listening in this workspace.
type Listener = (changes: ReadonlySet<ChangeScope>) => Promise<void> | void;
const readers = new Set<Listener>();
export function onWorkspaceRefresh(scope: ChangeScope[], read: () => Promise<void> | void) {
  const epoch = workspaceGeneration;
  const listener: Listener = changes => {
    if (epoch === workspaceGeneration && (changes.has('all') || scope.some(item => changes.has(item)))) return read();
  };
  readers.add(listener);
  return () => { readers.delete(listener); };
}
export async function refreshScreens(changes: ReadonlySet<ChangeScope>) {
  await Promise.allSettled(Array.from(readers, async listener => listener(changes)));
}

// Import/restore share the socket queue even if the transport is currently disconnected.
let schedule: (() => void) | undefined;
export function bindRefresh(request: () => void) {
  schedule = request;
  return () => { if (schedule === request) schedule = undefined; };
}
export function requestWorkspaceRefresh() {
  schedule?.();
}

// Avoid racing reads against optimistic mutations, including a socket echo
// received before the corresponding HTTP response.
const writes = new Map<Promise<unknown>, number>();
export function trackWrite(request: Promise<unknown>) {
  writes.set(request, workspaceGeneration);
  const done = () => writes.delete(request);
  void request.then(done, done);
}
export function writing() {
  return Array.from(writes.values()).includes(workspaceGeneration);
}
