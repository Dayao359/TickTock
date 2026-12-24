import { normalizeTask } from '@/shared/lib/taskUtils';
import { defaultListId, groupAgenda, groupIdFor, listIdFor, pendingCount, taskLists } from './taskViews';

const day = '2026-12-21';
const task = (id: string, date: string, extra: object = {}) => normalizeTask({ id, date, ...extra });

describe('Today agenda', () => {
  it('groups pending tasks across lists, excluding completed, trashed and undated items', () => {
    const yesterday = task('past', '2026-12-20', { groupId: 'work' });
    const due = task('now', day);
    const tomorrow = task('future', '2026-12-22');
    expect(groupAgenda([
      due, tomorrow, yesterday, task('done', day, { completed: true }),
      task('deleted', day, { deleted: true }), task('none', ''),
    ], day)).toEqual({ overdue: [yesterday], today: [due], future: [tomorrow] });
  });

  it('moves pending cards at the local date boundary without editing dates', () => {
    const tasks = [task('a', day), task('b', '2026-12-22')];
    expect(groupAgenda(tasks, '2026-12-22')).toEqual({
      overdue: [tasks[0]], today: [tasks[1]], future: [],
    });
  });

  it('holds checked rows in place without including them in pending counts', () => {
    const first = task('one', day);
    const middle = task('two', day, { completed: true });
    const last = task('three', day);
    const late = task('late', '2026-12-18', { completed: true });
    const tasks = [first, middle, last, late, task('old', day, { completed: true })];
    const during = groupAgenda(tasks, day, new Set(['two', 'late']));
    expect(during.today).toEqual([first, middle, last]);
    expect(pendingCount(during.today)).toBe(2);
    expect(during.overdue).toEqual([late]);
    expect(pendingCount(during.overdue)).toBe(0);
    expect(groupAgenda(tasks, day, new Set(['late'])).today).toEqual([first, last]);
    expect(groupAgenda(tasks, day).overdue).toEqual([]);
  });

  it('restores failed completions and never resurrects a deleted task during an exit', () => {
    const restored = task('restored', '2026-12-23');
    const deleted = task('deleted', day, { completed: true, deleted: true });
    const during = groupAgenda([restored, deleted], day, new Set(['restored', 'deleted']));
    expect(during.today).toEqual([]);
    expect(during.future).toEqual([restored]);
    expect(pendingCount(during.future)).toBe(1);
  });

  it('keeps pinned tasks first, then due dates and stable order within a day', () => {
    const tasks = [
      task('later', '2027-01-01'), task('first', '2026-12-22'),
      task('second', '2026-12-22'), task('pin', '2027-03-01', { pinned: true }),
    ];
    expect(groupAgenda(tasks, day).future.map(t => t.id)).toEqual(['pin', 'first', 'second', 'later']);
    expect(tasks[0].id).toBe('later');
  });
});

describe('built-in default list', () => {
  it('is present even with no other lists, and never sends a virtual ID when creating a task', () => {
    const [list] = taskLists([], '默认清单');
    expect(list.id).toBe(defaultListId);
    expect(groupIdFor(list.id)).toBeUndefined();
    expect(groupIdFor('work')).toBe('work');
  });

  it('includes existing ungrouped cards regardless of date, and reflects moves between lists', () => {
    const item = task('a', '');
    expect(listIdFor(item)).toBe(defaultListId);
    expect(listIdFor({ ...item, groupId: 'work' })).toBe('work');
    expect(listIdFor({ ...item, groupId: null })).toBe(defaultListId);
  });
});
