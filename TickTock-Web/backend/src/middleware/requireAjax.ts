import { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/AppError';

export function requireAjax(req: Request, _res: Response, next: NextFunction) {
  if (req.get('X-Requested-With') !== 'XMLHttpRequest') {
    next(new AppError(403, 'Missing required AJAX request header', 'AJAX_REQUIRED'));
    return;
  }

  next();
}
