import { operations, type Draft } from './commands';
import type { PlanItem } from './plan';
import type { SavedOperation } from './batchEditor';
import type { Disabled } from './sandbox';

export type Entry = {
  item: PlanItem;
  state: 'pending' | 'saved' | 'skip' | 'blocked';
  result?: SavedOperation;
};
export type Review = {
  source: string;
  rows: Entry[];
  index: number | null;
  page: 'overview' | 'result' | 'form' | 'exit' | 'edit';
};

export function prepareReview(source: string, plan: PlanItem[], disabled: Disabled): Review {
  const rows = plan.map((item): Entry => {
    if ('blocked' in item) return { item, state: 'blocked' };
    const kind = item.draft.kind;
    if (disabled[kind]) {
      const title = operations[kind];
      return { item: { title, blocked: '「' + title + '」权限已关闭，可在 AI 设置中开启。' }, state: 'blocked' };
    }
    return { item, state: 'pending' };
  });
  return { source, rows, page: 'overview', index: null };
}

export function counts({ rows }: Review) {
  const result = { saved: 0, pending: 0, skip: 0, blocked: 0 };
  for (const row of rows) result[row.state]++;
  return result;
}

export function openItem(review: Review, index: number): Review {
  const row = review.rows[index];
  if (!row || (row.state !== 'pending' && row.state !== 'skip')) return review;
  return { ...review, index, page: 'form' };
}

export function backToReview(review: Review): Review {
  return { ...review, page: counts(review).pending ? 'overview' : 'result', index: null };
}

export function pendingAfter(rows: Entry[], index: number) {
  const next = rows.findIndex((row, i) => i > index && row.state === 'pending');
  return next >= 0 ? next : rows.findIndex(row => row.state === 'pending');
}

// Only a successful creation can supply a group ID. Never use an ID from a model.
export function assignment(review: Review, index: number) {
  const item = review.rows[index].item;
  if (!('draft' in item) || item.draft.kind !== 'task') return {};
  const ref = item.dependsOn;
  if (ref === undefined) return { requireGroup: item.missing === 'group' };
  const parent = ref < index ? review.rows[ref] : undefined;
  const groupId = parent?.state === 'saved' && 'draft' in parent.item && parent.item.draft.kind === 'list'
    ? parent.result?.groupId : undefined;
  return { groupId, requireGroup: !groupId };
}

export function completeItem(review: Review, result?: SavedOperation): Review {
  const index = review.index;
  if (index === null || review.page !== 'form') return review;
  const row = review.rows[index];
  if (!row || row.state === 'saved' || row.state === 'blocked') return review;
  const rows = review.rows.slice();
  rows[index] = result ? { ...row, state: 'saved', result } : { ...row, state: 'skip' };
  const next = pendingAfter(rows, index);
  return { ...review, rows, page: next < 0 ? 'result' : 'overview', index: null };
}

export function resumeSkipped(review: Review): Review {
  const rows = review.rows.map((row): Entry => row.state === 'skip' ? { ...row, state: 'pending' } : row);
  return { ...review, rows, index: null, page: 'overview' };
}

export function draftTitle(draft: Draft) {
  if (draft.kind === 'focus') return '番茄钟';
  return draft.kind === 'habit' ? draft.name : draft.title;
}
