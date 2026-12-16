import * as SecureStore from 'expo-secure-store';
import { activeServer, restoreServer, serverUnavailable } from './server';

it('restores the custom server exactly once before foreground and headless requests', async () => {
  jest.mocked(SecureStore.getItemAsync).mockResolvedValueOnce('https://saved.example.test:9443/api/v1');
  await Promise.all([restoreServer(), restoreServer()]);
  expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
  expect(serverUnavailable()).toBe(false);
  expect(activeServer()).toEqual({
    api: 'https://saved.example.test:9443/api/v1', socket: 'https://saved.example.test:9443',
    custom: true, issuer: '',
  });
});

it('blocks remote requests after a corrupted selection instead of falling back silently', async () => {
  await jest.isolateModulesAsync(async () => {
    const store = jest.requireMock<typeof import('expo-secure-store')>('expo-secure-store');
    jest.mocked(store.getItemAsync).mockResolvedValueOnce('https://user:pass@example.test');
    const fresh = jest.requireActual<typeof import('./server')>('./server');
    await fresh.restoreServer();
    expect(fresh.serverUnavailable()).toBe(true);
    await fresh.persistServer(null);
    expect(fresh.serverUnavailable()).toBe(false);
  });
});
