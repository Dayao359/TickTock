type EndpointOptions = {
  dev: boolean;
  origin: string;
  apiBase?: string;
  socketUrl?: string;
};

export function resolveEndpoints({ dev, origin, apiBase, socketUrl }: EndpointOptions) {
  const api = (apiBase?.trim() || (dev ? 'http://localhost:11100/api/v1' : '/api/v1')).replace(/\/+$/, '');
  const apiUrl = new URL(api, origin);
  // Socket.IO uses the server origin. A relative API path belongs to this site's reverse proxy.
  const socket = socketUrl?.trim() || apiUrl.origin;
  const realtime = new URL(socket, origin);
  if (!/^https?:$/.test(apiUrl.protocol) || !/^(https?|wss?):$/.test(realtime.protocol) ||
      [apiUrl, realtime].some(url => url.username || url.password || url.search || url.hash)) {
    throw Error('接口和实时服务地址不能包含凭据、查询参数或片段');
  }
  return { api, socket };
}

export const endpoints = resolveEndpoints({
  dev: import.meta.env.DEV,
  origin: window.location.origin,
  apiBase: import.meta.env.VITE_API_BASE_URL,
  socketUrl: import.meta.env.VITE_SOCKET_URL,
});

// A rebuilt site can point to a different backend without changing its browser origin.
const apiUrl = new URL(endpoints.api, window.location.origin).href;
const socketUrl = new URL(endpoints.socket, window.location.origin).href;
export const sessionKey = (key: string) => JSON.stringify(['ticktock', apiUrl, socketUrl, key]);
export const accountKey = (id: string) => JSON.stringify(['account', apiUrl, id]);
