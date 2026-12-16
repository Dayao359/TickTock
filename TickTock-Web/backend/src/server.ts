import { createServer } from 'http';
import dotenv from 'dotenv';
import { validateEnv } from './config';
import { startTrashCleanupCron } from './cron/trashCleanup';
import { startTaskReminderEmailCron } from './cron/taskReminderEmail';
import { initSocketServer } from './realtime/socketServer';
import { createApp } from './app';
import { isRedisEnabled } from './redis/client';
import type { Extension } from './entitlements';

export function startServer(extension?: Extension) {
  dotenv.config();
  validateEnv();

  const { app, allowedOrigins } = createApp(extension);
  const httpServer = createServer(app);
  const PORT = process.env.PORT || 11100;

  initSocketServer(httpServer);

  httpServer.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
    console.log(`CORS allowed origins: ${allowedOrigins.join(', ')}`);
    console.log(`Redis enabled: ${isRedisEnabled() ? 'yes' : 'no'}`);
    startTrashCleanupCron();
    startTaskReminderEmailCron();
  });
  return httpServer;
}
