import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { errorHandler } from './middleware/errorHandler';
import { globalLimiter } from './middleware/rateLimiter';
import routes from './routes/index';
import { success } from './utils/response';
import { swaggerSpec } from './swagger';
import { prisma } from './prisma';
import { entitlementRoutes, type Extension } from './entitlements';

export function createApp(extension?: Extension) {
  const app = express();
  if (process.env.TRUST_LOCAL_PROXY === 'true') app.set('trust proxy', 'loopback');

  const allowedOrigins = process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim()) : [];

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        callback(new Error(`CORS blocked: ${origin}`));
      },
      credentials: true,
    }),
  );

  app.use(helmet());
  app.use(globalLimiter);
  // The sync router authenticates before parsing image bodies.
  const parseJson = express.json();
  app.use((req, res, next) => req.path.startsWith('/api/v1/local-sync/') ? next() : parseJson(req,res,next));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/v1/health', (req: Request, res: Response) => {
    res.json(success({ status: 'ok', timestamp: new Date().toISOString() }));
  });

  app.get('/api/v1/ready', async (_req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      // Check an application table, so an empty database is never reported ready.
      await prisma.$queryRaw`SELECT 1 FROM admins LIMIT 1`;
      res.json(success({ status: 'ready' }));
    } catch {
      res.status(503).json({ success: false, error: { code: 'NOT_READY', message: 'Database unavailable' } });
    }
  });

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.use('/api/v1', entitlementRoutes(extension));
  app.use('/api/v1', routes);
  app.use(errorHandler);

  return { app, allowedOrigins };
}
