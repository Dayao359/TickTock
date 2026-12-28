import { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { createApp } from '../../src/app';
import { validateEnv } from '../../src/config';
import { requireAjax } from '../../src/middleware/requireAjax';
import { AuthService } from '../../src/services/authService';
import { hashRefreshToken } from '../../src/services/refreshSessionService';
import { AppError } from '../../src/utils/AppError';
import { clearRefreshCookie, getRefreshCookie, setRefreshCookie } from '../../src/utils/refreshCookie';

describe('authentication hardening helpers', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalJwtSecret = process.env.JWT_SECRET;
  const originalCorsOrigins = process.env.CORS_ORIGINS;

  const restoreEnv = (name: string, value?: string) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };

  afterEach(() => {
    restoreEnv('NODE_ENV', originalNodeEnv);
    restoreEnv('DATABASE_URL', originalDatabaseUrl);
    restoreEnv('JWT_SECRET', originalJwtSecret);
    restoreEnv('CORS_ORIGINS', originalCorsOrigins);
    vi.restoreAllMocks();
  });

  test('rejects access-token secrets shorter than 64 characters', () => {
    process.env.DATABASE_URL = 'mysql://local.invalid/TickTock';
    process.env.CORS_ORIGINS = 'http://localhost:11200';
    process.env.JWT_SECRET = 'too-short';

    expect(validateEnv).toThrow('JWT_SECRET 长度不能少于 64 个字符');

    process.env.JWT_SECRET = 'x'.repeat(64);
    expect(validateEnv).not.toThrow();
  });

  test('sets a host-only, HttpOnly, strict refresh cookie with the expected path', () => {
    process.env.NODE_ENV = 'production';
    const cookie = vi.fn();
    const expiresAt = new Date(Date.now() + 60_000);

    setRefreshCookie({ cookie } as unknown as Response, 'USER', 'opaque-token', expiresAt);

    expect(cookie).toHaveBeenCalledWith(
      'ticktock_user_refresh',
      'opaque-token',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'strict',
        path: '/api/v1/auth',
        expires: expiresAt,
      }),
    );
    expect(cookie.mock.calls[0][2]).not.toHaveProperty('domain');
  });

  test('uses a non-Secure cookie only in an explicit development environment', () => {
    process.env.NODE_ENV = 'development';
    const cookie = vi.fn();

    setRefreshCookie({ cookie } as unknown as Response, 'ADMIN', 'opaque-token', new Date());

    expect(cookie.mock.calls[0][2]).toEqual(expect.objectContaining({ secure: false, path: '/api/v1/admin/auth' }));
  });

  test('reads and clears only the subject-specific refresh cookie', () => {
    const req = {
      headers: { cookie: 'other=value; ticktock_user_refresh=user-token' },
    } as Request;
    const clearCookie = vi.fn();

    expect(getRefreshCookie(req, 'USER')).toBe('user-token');
    expect(getRefreshCookie(req, 'ADMIN')).toBeUndefined();

    clearRefreshCookie({ clearCookie } as unknown as Response, 'USER');
    expect(clearCookie).toHaveBeenCalledWith(
      'ticktock_user_refresh',
      expect.objectContaining({ httpOnly: true, sameSite: 'strict', path: '/api/v1/auth' }),
    );
  });

  test('requires the AJAX marker on refresh and logout requests', () => {
    const acceptedNext = vi.fn();
    requireAjax(
      { get: vi.fn().mockReturnValue('XMLHttpRequest') } as unknown as Request,
      {} as Response,
      acceptedNext as NextFunction,
    );
    expect(acceptedNext).toHaveBeenCalledWith();

    const rejectedNext = vi.fn();
    requireAjax(
      { get: vi.fn().mockReturnValue(undefined) } as unknown as Request,
      {} as Response,
      rejectedNext as NextFunction,
    );
    expect(rejectedNext.mock.calls[0][0]).toBeInstanceOf(AppError);
    expect((rejectedNext.mock.calls[0][0] as AppError).statusCode).toBe(403);
  });

  test('hashes refresh tokens deterministically without retaining the raw value', () => {
    const first = hashRefreshToken('opaque-token');
    const second = hashRefreshToken('opaque-token');

    expect(first).toBe(second);
    expect(first).toHaveLength(64);
    expect(first).not.toContain('opaque-token');
  });

  test('login keeps the refresh token out of the response body and sets it as a secure cookie', async () => {
    process.env.NODE_ENV = 'production';
    vi.spyOn(AuthService, 'userLogin').mockResolvedValue({
      accessToken: 'access-token',
      refreshToken: 'opaque-refresh-token',
      refreshExpiresAt: new Date('2030-01-01T00:00:00Z'),
      user: { id: 'user-1', email: 'user@example.invalid', name: 'User' },
    });
    const { app } = createApp();

    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ account: 'user@example.invalid', password: 'password' });

    expect(response.status).toBe(200);
    expect(response.headers['set-cookie'][0]).toContain('Expires=Tue, 01 Jan 2030 00:00:00 GMT');
    expect(response.body.data).toEqual({
      accessToken: 'access-token',
      user: { id: 'user-1', email: 'user@example.invalid', name: 'User' },
    });
    expect(JSON.stringify(response.body)).not.toContain('opaque-refresh-token');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['set-cookie'][0]).toContain('ticktock_user_refresh=opaque-refresh-token');
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(response.headers['set-cookie'][0]).toContain('Secure');
    expect(response.headers['set-cookie'][0]).toContain('SameSite=Strict');
    expect(response.headers['set-cookie'][0]).toContain('Path=/api/v1/auth');
  });

  test('refresh consumes only the HttpOnly cookie and rotates it', async () => {
    process.env.NODE_ENV = 'production';
    const user = { id: 'user-1', name: 'User', email: 'user@example.test' };
    const refresh = vi.spyOn(AuthService, 'userRefreshToken').mockResolvedValue({
      user,
      accessToken: 'next-access-token',
      refreshToken: 'next-refresh-token',
      refreshExpiresAt: new Date('2030-01-01T00:00:00Z'),
    });
    const { app } = createApp();

    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'ticktock_user_refresh=current-refresh-token')
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ refreshToken: 'body-token-must-be-ignored' });

    expect(response.status).toBe(200);
    expect(response.headers['set-cookie'][0]).toContain('Expires=Tue, 01 Jan 2030 00:00:00 GMT');
    expect(refresh).toHaveBeenCalledWith('current-refresh-token');
    expect(response.body.data).toEqual({ accessToken: 'next-access-token', user });
    expect(JSON.stringify(response.body)).not.toContain('next-refresh-token');
    expect(response.headers['set-cookie'][0]).toContain('ticktock_user_refresh=next-refresh-token');
  });

  test.each([401, 503])('refresh clears the cookie only on definitive rejection (%i)', async status => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(AuthService, 'userRefreshToken').mockRejectedValue(new AppError(status, 'unavailable'));
    const { app } = createApp();
    const response = await request(app).post('/api/v1/auth/refresh')
      .set('Cookie', 'ticktock_user_refresh=fixture').set('X-Requested-With', 'XMLHttpRequest');
    expect(response.status).toBe(status);
    if (status === 401) expect(response.headers['set-cookie'][0]).toContain('Expires=Thu, 01 Jan 1970');
    else expect(response.headers['set-cookie']).toBeUndefined();
  });

  test('refresh rejects requests without the AJAX marker before consuming the session', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const refresh = vi.spyOn(AuthService, 'userRefreshToken');
    const { app } = createApp();

    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', 'ticktock_user_refresh=current-refresh-token');

    expect(response.status).toBe(403);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('account lookup failures', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(['unavailable', 'disabled', 'wrong-subject'])('distinguishes %s from valid access', async mode => {
    const { createAuthMiddleware } = await import('../../src/middleware/createAuth');
    const jwt = await import('../../src/utils/jwt');
    vi.spyOn(jwt, 'verifyToken').mockReturnValue(mode === 'wrong-subject' ? { adminId: 'other' } : { userId: 'one' });
    const findEntity = vi.fn().mockResolvedValue({ status: 'DISABLED' });
    if (mode === 'unavailable') findEntity.mockRejectedValue(Error('database unavailable'));
    const middleware = createAuthMiddleware<{ userId: string }, { status: string }>({
      payloadIdKey: 'userId', findEntity, getStatus: entity => entity.status, reqKey: 'user',
    });
    const req = { headers: { authorization: 'Bearer fixture' } } as Request;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    await middleware(req, res as unknown as Response, next);
    expect(res.status).toHaveBeenCalledWith(mode === 'unavailable' ? 503 : 401);
    if (mode === 'wrong-subject') expect(findEntity).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
});
