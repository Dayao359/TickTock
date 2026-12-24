import { getUpdateReminder, saveUpdateReminder } from '@/shared/lib/storage';
import { checkRelease, type UpdateStatus } from './mobileUpdates';
import { isUpdateBusy, refreshApk, useApkTransfer, useUpdateTransfer } from './updateTransfer';

type Available = Exclude<UpdateStatus, { kind: 'message' }>;
export type UpdateOffer = Available & { downloaded: boolean };
const day = 24 * 60 * 60 * 1000;

// Multiple OTAs may target one native runtime. Postponing one must not hide the next.
function releaseKey({ kind, release }: Available) {
  return [kind, release.build, release.id.toLowerCase()].join(':');
}

export async function postponeUpdate(offer: Available) {
  const value = { release: releaseKey(offer), dismissedAt: Date.now() };
  await saveUpdateReminder(JSON.stringify(value)).catch(() => undefined);
}

function postponed(raw: string | null, offer: Available) {
  if (!raw) return false;
  try {
    const data = JSON.parse(raw);
    if (data?.release !== releaseKey(offer) || !Number.isSafeInteger(data.dismissedAt)) return false;
    const elapsed = Date.now() - data.dismissedAt;
    return elapsed >= 0 && elapsed < day;
  } catch {
    return false;
  }
}

function canOffer() {
  const { phase, display } = useUpdateTransfer.getState();
  return !isUpdateBusy() && phase === 'idle' && (!useApkTransfer.getState().retry || display === 'background');
}

export async function startupOffer(): Promise<UpdateOffer | null> {
  try {
    // DownloadManager can survive process death. Recover it before deciding what to offer.
    await refreshApk();
    if (!canOffer()) return null;
    const [result, reminder] = await Promise.all([checkRelease(), getUpdateReminder()]);
    if (result.kind === 'message' || !canOffer() || postponed(reminder, result)) return null;
    const apk = useApkTransfer.getState().status;
    if (apk.phase === 'ready' && (result.kind !== 'apk' || (apk.build ?? 0) > result.release.build)) return null;
    const downloaded = apk.phase === 'ready' && apk.build === result.release.build;
    return { ...result, downloaded };
  } catch {
    // Automatic checks are silent. Settings still exposes errors and always checks on demand.
    return null;
  }
}

export function releaseNotes(notes: string): string[] {
  // Display plain text, never actionable links or markup supplied by the release feed.
  return notes.slice(0, 12000).split(/\r?\n/)
    .map(line => line.trim()
      .replace(/^(?:#{1,6}\s+|[-*+•]\s+|\d{1,3}[.、)]\s*)/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\*\*|\x60/g, '').trim())
    .filter(line => line && !/^(?:更新内容|更新说明|更新日志|What's new|Changelog)[:：]?$/i.test(line))
    .slice(0, 80);
}
