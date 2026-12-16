import { Request, Response, NextFunction } from 'express';
import { ZodError, ZodTypeAny } from 'zod';
import { error } from '../utils/response';

export const validateBody = (schema: ZodTypeAny) => {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      req.body = await schema.parseAsync(req.body);
      next();
    } catch (err: any) {
      if (err instanceof ZodError) {
        res
          .status(400)
          .json(error(err.issues.map((e: any) => `${e.path.join('.')}: ${e.message}`).join(', '), 'VALIDATION_ERROR'));
      } else {
        next(err);
      }
    }
  };
};
