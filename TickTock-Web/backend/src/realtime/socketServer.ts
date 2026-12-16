import type { Scope } from './workspace';
import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { prisma } from '../prisma';
import { findActiveFrontendUser } from '../services/frontendAccount';
import { AdminJwtPayload, UserJwtPayload, verifyToken } from '../utils/jwt';

type AuthRole = 'user' | 'admin';

interface SocketAuthData {
  role: AuthRole;
  userId?: string;
  adminId?: string;
}

interface RealtimeNotificationPayload {
  message: string;
  type: 'INFO' | 'SUCCESS' | 'WARNING';
}

interface AnnouncementRealtimePayload {
  id: string;
  title: string;
  content: string;
  publishedAt: string | null;
}

let io: SocketIOServer | null = null;
const onlineUserConnections = new Map<string, number>();
const ADMIN_ROOM = 'admins';

const userRoom = (userId: string) => `user:${userId}`;

function getAccessToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return authToken;
  }

  const authHeader = socket.handshake.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return null;
}

function getOnlineUsersCount() {
  return onlineUserConnections.size;
}

function broadcastOnlineUsersCount() {
  if (!io) return;
  io.to(ADMIN_ROOM).emit('presence:online-users', { count: getOnlineUsersCount() });
}

function addOnlineUser(userId: string) {
  const prev = onlineUserConnections.get(userId) || 0;
  onlineUserConnections.set(userId, prev + 1);
}

function removeOnlineUser(userId: string) {
  const prev = onlineUserConnections.get(userId) || 0;
  if (prev <= 1) {
    onlineUserConnections.delete(userId);
  } else {
    onlineUserConnections.set(userId, prev - 1);
  }
}

export function initSocketServer(httpServer: HttpServer) {
  if (io) return io;

  const allowedOrigins = process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()) : [];

  io = new SocketIOServer(httpServer, {
    cors: {
      origin: allowedOrigins.length ? allowedOrigins : true,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const token = getAccessToken(socket);
    if (!token) return next(new Error('UNAUTHORIZED'));

    try {
      const decoded = verifyToken<Partial<UserJwtPayload & AdminJwtPayload> & { exp?: number }>(token);

      if (decoded.exp && decoded.exp * 1000 <= Date.now()) return next(new Error('UNAUTHORIZED'));
      socket.data.tokenExpiry = decoded.exp;
      if (decoded.userId && typeof decoded.userId === 'string') {
        const user = await findActiveFrontendUser(decoded.userId);
        if (!user) return next(new Error('UNAUTHORIZED'));
        socket.data.auth = { role: 'user', userId: user.id } as SocketAuthData;
        return next();
      }

      if (decoded.adminId && typeof decoded.adminId === 'string') {
        const admin = await prisma.admin.findUnique({ where: { id: decoded.adminId } });
        if (!admin || admin.status !== 'ACTIVE') return next(new Error('UNAUTHORIZED'));
        socket.data.auth = { role: 'admin', adminId: admin.id } as SocketAuthData;
        return next();
      }

      return next(new Error('UNAUTHORIZED'));
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const auth = socket.data.auth as SocketAuthData | undefined;
    if (!auth) {
      socket.disconnect();
      return;
    }

    // A connection must not keep listening forever on an expired access token.
    if (socket.data.tokenExpiry) {
      const expiry = setTimeout(() => socket.disconnect(true), Math.max(0, socket.data.tokenExpiry * 1000 - Date.now()));
      expiry.unref();
      socket.once('disconnect', () => clearTimeout(expiry));
    }
    if (auth.role === 'user' && auth.userId) {
      socket.join(userRoom(auth.userId));
      addOnlineUser(auth.userId);
      broadcastOnlineUsersCount();
    }

    if (auth.role === 'admin') {
      socket.join(ADMIN_ROOM);
      socket.emit('presence:online-users', { count: getOnlineUsersCount() });
    }

    socket.on('disconnect', () => {
      const disconnectedAuth = socket.data.auth as SocketAuthData | undefined;
      if (disconnectedAuth?.role === 'user' && disconnectedAuth.userId) {
        removeOnlineUser(disconnectedAuth.userId);
        broadcastOnlineUsersCount();
      }
    });
  });

  return io;
}

export function emitNotificationToUser(userId: string, payload: RealtimeNotificationPayload) {
  if (!io) return;
  io.to(userRoom(userId)).emit('notification:new', payload);
}

export function emitAnnouncementToUser(userId: string, payload: AnnouncementRealtimePayload) {
  if (!io) return;
  io.to(userRoom(userId)).emit('announcement:published', payload);
}

export function emitAnnouncementToAdmins(payload: AnnouncementRealtimePayload) {
  if (!io) return;
  io.to(ADMIN_ROOM).emit('announcement:published', payload);
}

export function emitWorkspaceChange(userId: string, scope: Scope) {
  io?.to(userRoom(userId)).emit('workspace:changed', { scope });
}
