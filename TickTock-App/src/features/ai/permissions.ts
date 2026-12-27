import { useEffect } from 'react';
import { create } from 'zustand';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { workspaceGeneration } from '../local/context';
import { scopedAccount } from '@/shared/config/server';
import { connection, proposePlan, type Connection, type Endpoint } from './provider';
import { readSaved, writeSaved, type Saved } from './vault';
import { AiError, explain, type Disabled } from './sandbox';

export function aiOwner(s: ReturnType<typeof useAuthStore.getState>) {
  if (!s.privacyAccepted || s.syncPending) return '';
  return s.localId ? 'local.' + s.localId : s.isAuthenticated && s.user?.id ? 'account.' + scopedAccount(s.user.id) : '';
}

type Session = {
  owner: string; epoch: number; ready: boolean; busy: boolean; error: string;
  endpoint?: Endpoint; enabled: boolean; disabled: Disabled;
};
const initial: Session = { owner: '', epoch: -1, ready: false, busy: false, error: '', enabled: false, disabled: {} };
const useSession = create<Session>(() => initial);

function current(s: Session) {
  return s === useSession.getState() && s.owner === aiOwner(useAuthStore.getState()) && s.epoch === workspaceGeneration;
}

export function ensureCurrent(s: Session) {
  if (!current(s) || !s.ready || s.busy) throw new AiError('用户或权限已变化，请重试。');
}

// Never publish credentials in Zustand snapshots, router params or workspace data.
function publish(s: Session, data: Saved) {
  if (!current(s)) return;
  const p = data.provider;
  useSession.setState({ enabled: !!p && data.enabled, disabled: data.disabled,
    endpoint: p && { base: p.base, model: p.model }, ready: true, busy: false, error: '' });
}

export function useAiSession() {
  const owner = useAuthStore(aiOwner);
  const epoch = workspaceGeneration;
  const session = useSession();
  useEffect(() => {
    const prev = useSession.getState();
    if (prev.owner === owner && prev.epoch === epoch && !prev.error) return;
    useSession.setState({ ...initial, owner, epoch }, true);
    const s = useSession.getState();
    void readSaved(owner).then(data => publish(s, data)).catch(e => {
      if (current(s)) useSession.setState({ error: explain(e) });
    });
  }, [owner, epoch]);
  return session.owner === owner && session.epoch === epoch ? session : initial;
}

export async function changeSettings(session: Session, change: (data: Saved) => Saved) {
  ensureCurrent(session);
  useSession.setState({ busy: true });
  const pending = useSession.getState();
  try {
    const saved = await readSaved(pending.owner);
    if (!current(pending)) throw new AiError('用户已切换。');
    const next = change(saved);
    await writeSaved(pending.owner, next);
    publish(pending, next);
  } finally {
    if (current(pending)) useSession.setState({ busy: false });
  }
}

export async function resolveConfig(session: Session, input: Connection, requireModel: boolean) {
  ensureCurrent(session);
  const saved = await readSaved(session.owner);
  ensureCurrent(session);
  return connection(input, saved.provider, requireModel);
}

export async function remotePlan(session: Session, text: string, signal: AbortSignal) {
  ensureCurrent(session);
  const data = await readSaved(session.owner);
  ensureCurrent(session);
  if (!data.provider || !data.enabled || session.endpoint?.base !== data.provider.base ||
    session.endpoint.model !== data.provider.model) throw new AiError('配置已改变，请检查 AI 设置。');
  const result = await proposePlan(connection(data.provider), text, data.disabled, signal);
  ensureCurrent(session);
  return result;
}
