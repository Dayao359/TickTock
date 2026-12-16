import { Request, Response, NextFunction } from 'express';
import { error } from '../utils/response';
import { HttpError } from '../utils/ownership';
import { AppError } from '../utils/AppError';

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  console.error('[Error]:', err);

  if (err instanceof AppError) {
    res.status(err.statusCode).json(error(err.message, err.code));
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.statusCode).json(err.body);
    return;
  }

  const statusCode = err.status || 500;
  const message = err.message || 'Internal Server Error';
  const code = err.code || 'INTERNAL_SERVER_ERROR';

  res.status(statusCode).json(error(message, code));
}
