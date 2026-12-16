import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, SOCKET_URL } from './index';

const SERVER_KEY = 'ticktock_server_v1';
const defaults = {
  api: API_BASE_URL, socket: SOCKET_URL, custom: false,
  issuer: process.env.EXPO_PUBLIC_UAC_ISSUER?.trim().replace(/\/+$/, '') || '',
};
export type Server = Readonly<typeof defaults>;
let current: Server = defaults;
let initialized: Promise<void> | undefined;
let invalid = false;
export const activeServer = () => current;
export const serverUnavailable = () => invalid;
export const serverKey = () => JSON.stringify([current.api, current.socket, current.issuer]);
export const scopedAccount = (account: string) => JSON.stringify([current.api, account]);

export function parseServer(value: string | null): Server {
  if (value === null) return defaults;
  const input = value.trim();
  // Parse the authority only. Reject credentials, encoded delimiters, relative
  // paths, ambiguous IPv4 notation and stray query/hash markers before URL normalizes them.
  const match = /^(https?):\/\/([a-zA-Z0-9.-]+|\[[\da-fA-F:]+\])(?::([1-9]\d{0,4}))?(?:\/api\/v1)?\/?$/.exec(input);
  if (!match || input.length > 300) throw Error('Invalid address');
  const url = new URL(input);
  const host = url.hostname;
  if (host !== match[2].toLowerCase() || (!host.startsWith('[') &&
    (host.length > 253 || host.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))))
    throw Error('Invalid host');
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(host))
    throw Error('HTTPS required');
  return { api: url.origin + '/api/v1', socket: url.origin, custom: true, issuer: '' };
}

// Both interactive startup and Android headless tasks must restore the chosen
// destination before reading any saved account or dispatching a request.
export function restoreServer(): Promise<void> {
  return (initialized ??= (async () => {
    if (Platform.OS === 'web') return;
    try {
      current = parseServer(await SecureStore.getItemAsync(SERVER_KEY));
    } catch {
      // Keep local mode accessible, but never fall back to a different server.
      invalid = true;
    }
  })());
}

export async function persistServer(value: string | null) {
  const server = parseServer(value);
  if (value === null) await SecureStore.deleteItemAsync(SERVER_KEY);
  else await SecureStore.setItemAsync(SERVER_KEY, server.api);
  current = server;
  invalid = false;
}
