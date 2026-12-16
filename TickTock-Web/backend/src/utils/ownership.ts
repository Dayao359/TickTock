import { error } from './response';

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    public body: any,
  ) {
    super(body?.error?.message || 'HttpError');
  }
}

export async function checkOwnership<T>(
  model: { findFirst: (args: any) => Promise<T | null> },
  id: string,
  userId: string,
  label = 'Resource',
): Promise<T> {
  const entity = await model.findFirst({ where: { id, userId } });
  if (!entity) {
    throw new HttpError(404, error(`${label} not found`, 'NOT_FOUND'));
  }
  return entity;
}
