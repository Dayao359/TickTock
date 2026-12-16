import { accountKey } from '../../../endpoints';
import { afterEach, expect, it, vi } from 'vitest';
import { timerRepository } from './focusTimer';
import type { WorkspaceClient } from './workspace';

const account = 'account-a';
const taskId = 'cl2txo1700001rvhf88bcwanf';
const key = 'ticktock-focus/' + accountKey(account);

afterEach(() => {
  localStorage.removeItem(key);
  vi.useRealTimers();
});

it('restores a legacy account timer with a CUID task and retries by session ID without losing a newer timer', async () => {
  vi.useFakeTimers();
  const put = vi.fn().mockRejectedValueOnce(new Error('Response lost')).mockResolvedValue({ success: true });
  const client: WorkspaceClient = { put, get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() };
  const saved = vi.fn();
  const previous = {
    id: '80c07bfa-7d33-497f-8b00-82e45c77c5a4', taskId, duration: 1, left: 1,
    startedAt: new Date().toISOString(), status: 'running' as const, end: Date.now() + 1000,
  };
  localStorage.setItem(key, JSON.stringify(previous));
  const first = timerRepository(undefined, account, client);
  expect(await first.load()).toEqual(previous);
  vi.advanceTimersByTime(1000);
  await first.apply('finish', 1, taskId, previous);
  await expect(first.upload(() => true, saved)).rejects.toThrow('Response lost');
  expect(saved).not.toHaveBeenCalled();

  const restored = timerRepository(undefined, account, client);
  expect(await restored.load()).toBeNull();
  const next = await restored.apply('start', 1500, null, null);
  await first.apply('pause', 1, taskId, previous);
  await restored.upload(() => true, saved);
  await restored.upload(() => true, saved);
  expect(await restored.load()).toEqual(next.timer);
  expect(put).toHaveBeenCalledTimes(2);
  expect(put.mock.calls[1]).toEqual(put.mock.calls[0]);
  expect(put).toHaveBeenCalledWith('/focus-sessions/' + previous.id, {
    accountId: account, taskId, duration: 1, startedAt: previous.startedAt, completed: true,
  });
  expect(saved).toHaveBeenCalledTimes(1);
});
