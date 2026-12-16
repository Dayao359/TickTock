import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// Real HTTP and Socket.IO, isolated to an ephemeral loopback port. Never contact the configured server.
it('mounts account data, merges broadcasts, and renews the token after server disconnect', async () => {
  const user = { id: 'alice', email: 'alice@example.test', name: 'Alice' };
  const calls: string[] = [];
  const tokens: string[] = [];
  let expired = false;
  let title = 'original';
  const http = createServer((request, response) => {
    response.setHeader('Access-Control-Allow-Origin', location.origin);
    response.setHeader('Access-Control-Allow-Credentials', 'true');
    response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Requested-With');
    if (request.method === 'OPTIONS') return response.writeHead(204).end();
    response.setHeader('Content-Type', 'application/json');
    const path = request.url!.split('?')[0];
    calls.push(path);
    if (path === '/api/v1/auth/refresh') {
      return response.end(JSON.stringify({ success: true, data: { accessToken: 'second', user } }));
    }
    if (request.headers.authorization !== 'Bearer ' + (expired ? 'second' : 'first')) {
      return response.writeHead(401).end('{}');
    }
    const data = path === '/api/v1/tasks' ? [{ id: 't', title }]
      : path === '/api/v1/auth/me' ? { user } : [];
    response.end(JSON.stringify({ success: true, data }));
  });
  const io = new Server(http);
  io.on('connection', socket => { tokens.push(socket.handshake.auth.token); });
  await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + (http.address() as { port: number }).port;
  vi.stubEnv('VITE_API_BASE_URL', origin + '/api/v1');
  vi.stubEnv('VITE_SOCKET_URL', '');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const node = document.createElement('div');
  const root = createRoot(node);
  async function until(check: () => boolean) {
    const start = Date.now();
    while (!check() && Date.now() - start < 6500) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
    }
    expect(check(), JSON.stringify({ calls, tokens, text: node.textContent })).toBe(true);
  }
  try {
    const { userSession } = await import('../../../userSession');
    userSession.login('first', user);
    const { apiClient } = await import('../api/client');
    expect(apiClient.defaults.baseURL).toBe(origin + '/api/v1');
    const { TaskProvider, useTaskStore } = await import('../store/TaskStore');
    const { Workspace } = await import('../mobile/workspace');
    function View() {
      const { tasks } = useTaskStore();
      return createElement('output', null, tasks[0]?.title);
    }
    const view = createElement(TaskProvider, { children: createElement(View) });
    await act(async () => root.render(view));
    await until(() => tokens.length === 1 && node.textContent === 'original');
    title = 'remote';
    for (let i = 0; i < 40; i++) io.emit('workspace:changed', { scope: 'tasks' });
    await until(() => node.textContent === 'remote');
    expect(calls.filter(path => path === '/api/v1/tasks')).toHaveLength(2);
    expect(calls.filter(path => path === '/api/v1/groups')).toHaveLength(1);
    expired = true;
    title = 'after reconnect';
    io.disconnectSockets(true);
    await until(() => tokens.includes('second'));
    await until(() => node.textContent === 'after reconnect');
    expect(calls.filter(path => path === '/api/v1/auth/refresh')).toHaveLength(1);
    const local = vi.fn(async () => ({ data: [{ id: 't', title: 'local' }] }));
    const client = { get: local, post: local, put: local, patch: local, delete: local };
    const before = calls.length;
    await act(async () => root.render(createElement(Workspace.Provider, {
      value: { client, profileId: 'local' }, children: view,
    })));
    await until(() => node.textContent === 'local' && !io.sockets.sockets.size);
    window.dispatchEvent(new Event('focus'));
    io.emit('workspace:changed', { scope: 'all' });
    await new Promise(resolve => setTimeout(resolve, 450));
    expect(calls).toHaveLength(before);
  } finally {
    await act(async () => root.unmount());
    await io.close();
  }
}, 22000);
