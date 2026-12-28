import { Request, Response, NextFunction, RequestHandler } from 'express';
import { verifyToken } from '../utils/jwt';
import { error } from '../utils/response';

interface AuthConfig<TPayload, TEntity> {
  payloadIdKey: keyof TPayload;
  findEntity: (id: string) => Promise<TEntity | null>;
  getStatus: (entity: TEntity) => string;
  reqKey: 'admin' | 'user';
}

export function createAuthMiddleware<TPayload, TEntity>(config: AuthConfig<TPayload, TEntity>): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json(error('Unauthorized', 'UNAUTHORIZED'));
      return;
    }

    const token = authHeader.split(' ')[1];
    let decoded: TPayload;
    try {
      decoded = verifyToken<TPayload>(token);
      if (typeof decoded[config.payloadIdKey] !== 'string') throw Error('Wrong token subject');
    } catch {
      res.status(401).json(error('Invalid or expired token', 'UNAUTHORIZED'));
      return;
    }
    try {
      const entity = await config.findEntity(decoded[config.payloadIdKey] as string);

      if (!entity || config.getStatus(entity) !== 'ACTIVE') {
        res
          .status(401)
          .json(error(`${config.reqKey === 'admin' ? 'Admin' : 'User'} disabled or not found`, 'UNAUTHORIZED'));
        return;
      }

      (req as any)[config.reqKey] = entity;
      next();
    } catch {
      // A lookup outage does not invalidate the bearer or the refresh session.
      res.status(503).json(error('Account lookup unavailable', 'SERVICE_UNAVAILABLE'));
    }
  };
}
