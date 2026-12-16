import jwt from 'jsonwebtoken';

const getSecret = () => process.env.JWT_SECRET!;

export interface AdminJwtPayload {
  adminId: string;
  role: string;
}

export interface UserJwtPayload {
  userId: string;
  email: string;
}

/** Short-lived access token (15 minutes) */
export function signAccessToken(payload: AdminJwtPayload | UserJwtPayload): string {
  return jwt.sign(payload, getSecret() as jwt.Secret, { expiresIn: '15m' });
}

/** Verify access token */
export function verifyToken<T>(token: string): T {
  return jwt.verify(token, getSecret()) as T;
}

/**
 * @deprecated Use signAccessToken instead
 */
export function signToken(payload: AdminJwtPayload | UserJwtPayload): string {
  return signAccessToken(payload);
}
