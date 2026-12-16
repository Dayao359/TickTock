import { createContext, useContext, useLayoutEffect } from 'react';
import { activeSession, apiClient } from '../api/client';
import type { WorkspaceClient } from '../mobile/workspace';

export type Scope = 'tasks' | 'groups' | 'focus-sessions' | 'habits' | 'countdown-events' | 'notifications' | 'profile' | 'all';
type Listener = (changes: Set<Scope>) => void | Promise<void>;
export const RefreshListeners = createContext<Set<Listener> | null>(null);

// The provider belongs to one authenticated login only. Local profiles have no listeners.
export function useWorkspaceRefresh(scopes: Scope[], read: () => void | Promise<void>, active = true) {
  const listeners = useContext(RefreshListeners);
  useLayoutEffect(() => {
    if (!active || !listeners) return;
    const listener: Listener = changes => {
      if (changes.has('all') || scopes.some(scope => changes.has(scope))) return read();
    };
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, [listeners, scopes, read, active]);
}

export function accountWorkspace(id: string, generation: string) {
  const listeners = new Set<Listener>();
  const writes = new Set<Promise<unknown>>();
  let version = 0;

  function guard() {
    if (activeSession()?.generation !== generation) throw Error('登录会话已变化');
  }
  function write(method: 'post' | 'put' | 'patch' | 'delete'): WorkspaceClient['post'] {
    return async (path, data) => {
      guard();
      version++;
      const request = apiClient.request({ method, url: path, data, workspaceId: id });
      writes.add(request);
      try {
        const result = await request;
        guard();
        return result;
      } finally {
        writes.delete(request);
      }
    };
  }
  const client: WorkspaceClient = {
    get: async (url, options) => {
      guard();
      const result = await apiClient.get(url, { ...options, workspaceId: id });
      guard();
      return result;
    },
    post: write('post'), patch: write('patch'), put: write('put'), delete: write('delete'),
  };
  return {
    generation, client, listeners,
    revision: () => version,
    async idle() {
      while (writes.size) await Promise.allSettled(writes);
      guard();
    },
  };
}
