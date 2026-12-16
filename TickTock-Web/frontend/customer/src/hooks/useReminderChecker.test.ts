import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useReminderChecker } from './useReminderChecker';

const markReminderFired = vi.fn();
const showToast = vi.fn();
const task = (id: string, delay: number) => ({
  id, title: id, reminder: new Date(Date.now() + delay).toISOString(),
  deleted: false, completed: false, reminderFired: false,
});
let tasks: ReturnType<typeof task>[];
vi.mock('../store/TaskStore', () => ({ useTaskStore: () => ({ tasks, markReminderFired }) }));

function Probe() {
  useReminderChecker(showToast);
  return null;
}

describe('task reminder deadlines', () => {
  let root: ReturnType<typeof createRoot>;
  function render() {
    act(() => { root.render(createElement(Probe)); });
  }
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.createElement('div'));
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it('wakes at each deadline and ignores ineligible tasks', () => {
    tasks = [
      task('later', 65_100), task('first', 340),
      { ...task('removed', 0), deleted: true },
      { ...task('done', 0), completed: true },
      { ...task('fired', 0), reminderFired: true },
      { ...task('bad', 0), reminder: 'invalid' },
    ];
    render();
    vi.advanceTimersByTime(339);
    expect(markReminderFired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(markReminderFired.mock.calls).toEqual([['first']]);
    vi.advanceTimersByTime(64_760);
    expect(markReminderFired.mock.calls).toEqual([['first'], ['later']]);
  });

  it('catches up once after sleep, including after an optimistic update rolls back', () => {
    vi.stubGlobal('Notification', { permission: 'denied' });
    tasks = [task('wake', 5_000)];
    render();
    vi.setSystemTime(Date.now() + 90_000);
    window.dispatchEvent(new Event('pageshow'));
    window.dispatchEvent(new Event('focus'));
    tasks = [{ ...tasks[0], reminderFired: true }];
    render();
    tasks = [{ ...tasks[0], reminderFired: false }];
    render();
    expect(markReminderFired).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledTimes(1);
    tasks = [task('wake', 5_000)];
    render();
    vi.advanceTimersByTime(5_000);
    expect(showToast).toHaveBeenCalledTimes(2);
  });

  it('reschedules if the clock goes back, and falls back when notifications cannot open', () => {
    vi.stubGlobal('Notification', class {
      static permission = 'granted';
      constructor() { throw new Error('Service worker required'); }
    });
    tasks = [task('clock', 1_000)];
    render();
    vi.setSystemTime(Date.now() - 10_000);
    vi.advanceTimersByTime(1_000);
    expect(showToast).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(showToast).toHaveBeenCalledTimes(1);
  });
});
