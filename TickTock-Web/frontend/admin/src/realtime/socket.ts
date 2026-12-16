import { io, Socket } from 'socket.io-client';
import { endpoints } from '../../../endpoints';

let socket: Socket | null = null;

export function connectAdminSocket(token?: string | null) {
  if (!token) return null;
  if (socket?.connected) return socket;

  if (socket) {
    socket.disconnect();
  }

  socket = io(endpoints.socket, {
    transports: ['websocket'],
    auth: { token },
  });

  return socket;
}

export function disconnectAdminSocket() {
  if (!socket) return;
  socket.disconnect();
  socket = null;
}
