import request from 'supertest';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app';
import { signAccessToken } from '../src/utils/jwt';
import { baseFeatures, type EntitlementProvider } from '../src/entitlements';
import { AppError } from '../src/utils/AppError';

vi.mock('../src/services/frontendAccount', () => ({
  findActiveFrontendUser: async (id: string) => id === 'owner' ? { id, status: 'ACTIVE' } : null,
}));

beforeAll(() => { process.env.JWT_SECRET = randomBytes(48).toString('hex'); });
const auth = () => 'Bearer ' + signAccessToken({ userId: 'owner', email: 'owner@example.invalid' });
const path = '/api/v1/entitlements';

test('community is independent of environment flags and client claims', async () => {
  process.env.ENABLE_EXTENSIONS = 'true';
  const { app } = createApp();
  await request(app).get(path).expect(401);
  const r = await request(app).get(path + '?userId=other&plan=other').set('Authorization', auth()).expect(200);
  expect(r.headers['cache-control']).toContain('no-store');
  expect(r.body.data).toEqual({ plan: 'community', status: 'community', validFrom: null, expiresAt: null, features: baseFeatures() });
  await request(app).post('/api/v1/extensions/test').set('Authorization', auth()).expect(404);
  await request(app).post(path).set('Authorization', auth()).send({ plan: 'other' }).expect(404);
  delete process.env.ENABLE_EXTENSIONS;
});

test('authorization runs before dispatch with server-selected identity and feature', async () => {
  const consume = vi.fn().mockRejectedValueOnce(new AppError(403, 'denied', 'DENIED')).mockResolvedValue(undefined);
  const provider: EntitlementProvider = {
    read: async () => ({ plan: 'demo', status: 'active', validFrom: null, expiresAt: null, features: {} }),
    consume,
  };
  const handle = vi.fn((_req, res) => { res.sendStatus(204); });
  const extension = { provider, actions: [{ name: 'test', feature: 'example', handle }] };
  const { app } = createApp(extension);
  const action = '/api/v1/extensions/test';
  await request(app).post(action).expect(401);
  expect(consume).not.toHaveBeenCalled();
  await request(app).post(action).set('Authorization', auth()).set('X-Plan', 'other')
    .send({ userId: 'other', feature: 'export', used: -100 }).expect(403);
  expect(consume).toHaveBeenCalledWith('owner', 'example');
  expect(handle).not.toHaveBeenCalled();
  await request(app).post(action).set('Authorization', auth()).expect(204);
  expect(handle).toHaveBeenCalledTimes(1);
  expect(() => createApp({ ...extension, actions: [{ name: 'bad', feature: 'sync', handle }] })).toThrow();
});
