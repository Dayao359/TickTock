import type { RequestHandler } from 'express';
import { emitWorkspaceChange } from './socketServer';

const scopes = ['tasks', 'groups', 'focus-sessions', 'countdown-events', 'habits', 'notifications'] as const;
export type Scope = (typeof scopes)[number] | 'all' | 'profile';

export function mutationScope(method: string, path: string): Scope | undefined {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return;
  const resource = path.toLowerCase().replace(/\/+$/, '');
  if (resource === '/auth/profile') return 'profile';
  if (resource === '/local-sync/backup') return 'all';
  return scopes.find(scope => resource === '/' + scope || resource.startsWith('/' + scope + '/'));
}

// A mutation may fail validation or roll back. Notify only after a successful response.
// No IDs or record content come from a client-supplied room or travel in the event.
export const notifyWorkspace: RequestHandler = (req, res, next) => {
  const scope = mutationScope(req.method, req.path);
  if (scope) {
    res.once('finish', () => {
      if (req.user?.id && res.statusCode >= 200 && res.statusCode < 300) {
        emitWorkspaceChange(req.user.id, scope);
      }
    });
  }
  next();
};
