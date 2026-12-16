import { UserJwtPayload } from '../utils/jwt';
import { findActiveFrontendUser } from '../services/frontendAccount';
import { createAuthMiddleware } from './createAuth';

export const userAuth = createAuthMiddleware<UserJwtPayload, any>({
  payloadIdKey: 'userId',
  findEntity: findActiveFrontendUser,
  getStatus: (user) => user.status,
  reqKey: 'user',
});
