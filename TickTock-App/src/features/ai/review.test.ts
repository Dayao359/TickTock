import type { PlanItem } from './plan';
import {
  assignment, backToReview, completeItem, counts, openItem, pendingAfter, prepareReview, resumeSkipped,
} from './review';

const list = { draft: { kind: 'list', title: '旅行' } } as const;
const task = { draft: { kind: 'task', title: '订票', date: '2027-01-15', priority: 'none' } } as const;
const habit = { draft: { kind: 'habit', name: '喝水', count: 8, weekly: false } } as const;
const focus = { draft: { kind: 'focus', changes: { work: 45, short: 10 } } } as const;
const blocked = { title: '删除任务', blocked: 'AI 暂不支持删除任务。' };
const start = (...items: PlanItem[]) => prepareReview('本次指令', items, {});
const createdList = { title: '出行', groupId: 'saved-list-id' };

describe('multi-action review', () => {
  it('keeps every row pending until the editor reports a save or the user explicitly skips', () => {
    const initial = start(task, focus);
    const form = openItem(initial, 0);
    expect(form).toMatchObject({ source: '本次指令', page: 'form', index: 0 });
    expect(backToReview(form)).toEqual(initial);
    expect(completeItem(backToReview(form), { title: 'late result' })).toEqual(initial);
    expect(completeItem({ ...form, page: 'exit' }, { title: 'late result' }).rows).toEqual(initial.rows);
    expect(counts(initial)).toEqual({ saved: 0, pending: 2, blocked: 0, skip: 0 });
  });

  it('selects pending rows in order, wrapping when a user starts in the middle', () => {
    const initial = start(list, task, blocked, focus, habit);
    const first = completeItem(openItem(initial, 1), { title: '订高铁票' });
    expect(pendingAfter(first.rows, 1)).toBe(3);
    const second = completeItem(openItem(first, 3));
    expect(pendingAfter(second.rows, 3)).toBe(4);
    const third = completeItem(openItem(second, 4), { title: '喝水' });
    expect(pendingAfter(third.rows, 4)).toBe(0);
    const final = completeItem(openItem(third, 0), createdList);
    expect(pendingAfter(final.rows, 0)).toBe(-1);
    expect(final).toMatchObject({ page: 'result', index: null });
    expect(counts(final)).toEqual({ saved: 3, pending: 0, blocked: 1, skip: 1 });
    expect(initial.rows[1]).toEqual({ item: task, state: 'pending' });
  });

  it('can revisit a skipped item from the result or restore only skipped rows', () => {
    const first = completeItem(openItem(start(list, task, blocked, focus), 0), createdList);
    const second = completeItem(openItem(first, 1));
    const result = completeItem(openItem(second, 3));
    expect(backToReview(openItem(result, 1))).toEqual(result);
    const retry = resumeSkipped(result);
    expect(retry).toMatchObject({ page: 'overview', index: null });
    expect(retry.rows.map(row => row.state)).toEqual(['saved', 'pending', 'blocked', 'pending']);
    expect(retry.rows[0].result).toEqual(createdList);
    expect(retry.rows[2].item).toEqual(blocked);
    expect(counts(result).skip).toBe(2);
    const saved = completeItem(openItem(result, 1), { title: '订票' });
    expect(saved.page).toBe('result');
    expect(counts(saved)).toEqual({ saved: 2, skip: 1, pending: 0, blocked: 1 });
  });

  it('cannot reopen or overwrite saved, blocked or unavailable rows', () => {
    const result = completeItem(openItem(start(list, blocked), 0), createdList);
    for (const index of [-1, 0, 1, 2]) {
      expect(openItem(result, index)).toBe(result);
      const stale = { ...result, page: 'form' as const, index };
      expect(completeItem(stale, { title: '重复提交' })).toBe(stale);
      expect(completeItem(stale)).toBe(stale);
    }
    expect(result.rows[0].result).toEqual(createdList);
  });

  it('disables newly forbidden drafts while preserving local refusal reasons and valid siblings', () => {
    const review = prepareReview('混合指令', [blocked, focus, habit, task], { focus: true, habit: true });
    expect(counts(review)).toEqual({ saved: 0, pending: 1, skip: 0, blocked: 3 });
    expect(review.rows[0].item).toEqual(blocked);
    for (const i of [1, 2]) {
      expect(review.rows[i].item).toEqual({ title: expect.any(String), blocked: expect.stringContaining('权限已关闭') });
      expect(openItem(review, i)).toBe(review);
    }
    expect(pendingAfter(review.rows, -1)).toBe(3);
    expect(openItem(review, 3).page).toBe('form');
  });
});

describe('review task assignment', () => {
  const linked = { ...task, dependsOn: 0 };

  it('derives the list ID exclusively from an earlier successful list creation', () => {
    const fakeList = { ...list, groupId: 'untrusted', draft: { ...list.draft, id: 'untrusted' } };
    const fakeTask = { ...linked, groupId: 'untrusted', draft: { ...linked.draft, groupId: 'untrusted' } };
    const review = start(fakeList, fakeTask);
    expect(assignment(review, 1)).toEqual({ requireGroup: true });
    const skipped = completeItem(openItem(review, 0));
    expect(assignment(skipped, 1)).toEqual({ requireGroup: true });
    const saved = completeItem(openItem(skipped, 0), createdList);
    expect(assignment(saved, 1)).toEqual({ groupId: createdList.groupId, requireGroup: false });
    expect(assignment(saved, 0)).toEqual({});
  });

  it('requires manual selection for missing, blocked, unsaved and non-list dependencies', () => {
    const disabled = prepareReview('清单未授权', [list, linked], { list: true });
    const noID = completeItem(openItem(start(list, linked), 0), { title: '旅行' });
    const wrongType = completeItem(openItem(start(task, linked), 0), { title: '订票', groupId: 'other' });
    const forward = completeItem(openItem(start({ ...task, dependsOn: 1 }, list), 1), createdList);
    for (const review of [disabled, noID, wrongType, start(blocked, linked)]) {
      expect(assignment(review, 1)).toEqual({ requireGroup: true });
    }
    expect(assignment(forward, 0)).toEqual({ requireGroup: true });
    expect(assignment(start({ ...task, missing: 'group' }), 0)).toEqual({ requireGroup: true });
    expect(assignment(start(task), 0)).toEqual({ requireGroup: false });
  });
});
