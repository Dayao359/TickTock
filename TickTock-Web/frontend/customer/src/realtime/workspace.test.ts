import { afterEach, expect, it, vi } from 'vitest';
import { accountWorkspace } from './workspace';

const state = vi.hoisted(() => ({ generation: 'one', get: vi.fn(), request: vi.fn() }));
vi.mock('../api/client', () => ({
  activeSession: () => ({ generation: state.generation }),
  apiClient: { get: state.get, request: state.request },
}));

afterEach(() => {
  state.generation = 'one';
  vi.clearAllMocks();
});

it('rejects late pages and queued writes after switching accounts', async () => {
  let finish: (value: unknown) => void;
  state.get.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const { client } = accountWorkspace('alice', 'one');
  const reply = client.get('/tasks');
  state.generation = 'two';
  finish({ data: [{ title: 'old' }] });
  await expect(reply).rejects.toThrow('登录会话已变化');
  await expect(client.get('/tasks?page=2')).rejects.toThrow();
  await expect(client.put('/tasks/1', { title: 'old' })).rejects.toThrow();
  expect(state.get).toHaveBeenCalledTimes(1);
  expect(state.request).not.toHaveBeenCalled();
});

it('waits for pending mutations before pulling a remote snapshot', async () => {
  let finish: (value: unknown) => void;
  state.request.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const account = accountWorkspace('alice', 'one');
  const before = account.revision();
  const writing = account.client.patch('/tasks/1', { title: 'new' });
  const ready = vi.fn();
  const idle = account.idle().then(ready);
  await Promise.resolve();
  expect(ready).not.toHaveBeenCalled();
  finish({ data: {} });
  await Promise.all([writing, idle]);
  expect(ready).toHaveBeenCalledOnce();
  expect(account.revision()).toBeGreaterThan(before);
});
