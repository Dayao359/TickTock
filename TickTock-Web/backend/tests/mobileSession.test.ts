import express from 'express';
import request from 'supertest';
import router from '../src/routes/user/auth';
import { AuthService } from '../src/services/authService';
import { errorHandler } from '../src/middleware/errorHandler';

vi.mock('../src/services/authService', () => ({
  AuthService: { userLogin: vi.fn(), userRefreshToken: vi.fn(), userLogout: vi.fn() },
}));

const session = {
  user: { id: 'fixture', name: 'Tester', email: 'tester@example.test' },
  accessToken: 'fixture-access', refreshToken: 'fixture-rotated',
  refreshExpiresAt: new Date(Date.now() + 60000),
};
const app = express().use(express.json()).use(router).use(errorHandler);
const mobile = { 'X-TickTock-Session': 'native', 'X-Requested-With': 'XMLHttpRequest' };
const cookie = 'ticktock_user_refresh=fixture-web';
const login = { account: 'tester', password: 'fixture-password' };
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(AuthService.userLogin).mockResolvedValue(session);
  vi.mocked(AuthService.userRefreshToken).mockResolvedValue(session);
});

test('native sign-in and rotation return both tokens and never use cookies', async () => {
  const result = await request(app).post('/login').set(mobile).send(login).expect(200);
  expect(result.headers['set-cookie']).toBeUndefined();
  expect(result.body.data.refreshToken).toBe(session.refreshToken);
  const rotated = await request(app).post('/refresh').set(mobile).set('Cookie', cookie)
    .send({ refreshToken: 'fixture-app' }).expect(200);
  expect(AuthService.userRefreshToken).toHaveBeenCalledWith('fixture-app');
  expect(rotated.headers['set-cookie']).toBeUndefined();
  expect(rotated.body.data.refreshToken).toBe(session.refreshToken);
  await request(app).post('/logout').set(mobile).set('Cookie', cookie)
    .send({ refreshToken: 'fixture-app' }).expect(200);
  expect(AuthService.userLogout).toHaveBeenCalledWith('fixture-app');
});

test('adding a header cannot exchange an HttpOnly browser cookie for a readable token', async () => {
  await request(app).post('/refresh').set(mobile).set('Cookie', cookie).send({}).expect(401);
  expect(AuthService.userRefreshToken).not.toHaveBeenCalled();
  const web = await request(app).post('/refresh').set('Cookie', cookie)
    .set('X-Requested-With', 'XMLHttpRequest').send({ refreshToken: 'fixture-app' }).expect(200);
  expect(AuthService.userRefreshToken).toHaveBeenCalledWith('fixture-web');
  expect(web.body.data.refreshToken).toBeUndefined();
  expect(web.headers['set-cookie'][0]).toContain('HttpOnly');
  const signedIn = await request(app).post('/login').send(login).expect(200);
  expect(signedIn.body.data.refreshToken).toBeUndefined();
  expect(signedIn.headers['set-cookie'][0]).toContain('HttpOnly');
});
