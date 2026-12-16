import { createContext, useContext, type Context } from 'react';
import { apiClient } from '../api/client';

type Request = (path: string, body?: Record<string, unknown>) => Promise<{ data: any; success?: boolean }>;
export interface WorkspaceClient {
  get: Request;
  post: Request;
  put: Request;
  patch: Request;
  delete: Request;
}
type WorkspaceValue = { client: WorkspaceClient; profileId?: string };
// Vite may load two timestamped URLs during an update. A different context would
// silently send a local consumer to the default (account) client.
const hot = import.meta.hot;
export const Workspace: Context<WorkspaceValue> =
  hot?.data?.workspace ?? createContext<WorkspaceValue>({ client: apiClient });
if (hot?.data) hot.data.workspace = Workspace;
export const useWorkspace = () => useContext(Workspace);
