import { fetch } from 'expo/fetch';
import type { Server } from '@/shared/config/server';

// Never use the authenticated client to test an untrusted destination.
export async function probeServer(server: Server) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(server.api + '/health', {
      credentials: 'omit', redirect: 'error', signal: controller.signal,
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    });
    if (!response.ok || response.redirected || !response.headers.get('content-type')?.includes('application/json'))
      throw Error('Invalid response');
    const body = await response.json();
    if (body?.success !== true || body?.data?.status !== 'ok') throw Error('Invalid response');
  } finally {
    clearTimeout(timer);
  }
}
