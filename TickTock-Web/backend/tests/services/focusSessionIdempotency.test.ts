import { Prisma } from '@prisma/client';
import express, { type RequestHandler } from 'express';
import request from 'supertest';
import { prisma } from '../../src/prisma';
import { FocusSessionService } from '../../src/services/focusSessionService';
import router from '../../src/routes/user/focusSessions';
import { errorHandler } from '../../src/middleware/errorHandler';

vi.mock('../../src/prisma', () => ({
  prisma: { focusSession: { create: vi.fn(), findFirstOrThrow: vi.fn() } },
}));
vi.mock('../../src/middleware/userAuth', () => ({
  userAuth: ((req, _res, next) => {
    req.user = { id: 'B' } as NonNullable<typeof req.user>;
    next();
  }) satisfies RequestHandler,
}));

test('retries reuse one immutable record per account and client session', async () => {
  const data = { startedAt: '2026-01-01T12:00:00.000Z', duration: 180, completed: true };
  const create = vi.mocked(prisma.focusSession.create);
  const read = vi.mocked(prisma.focusSession.findFirstOrThrow);
  const id = '820d0824-d839-483d-898e-228bdd31404e';
  const duplicate = new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'test' });
  create.mockResolvedValueOnce({} as never).mockRejectedValueOnce(duplicate);
  await FocusSessionService.saveSession('A', id, data);
  await FocusSessionService.saveSession('A', id, { ...data, duration: 999 });
  const key = create.mock.calls[0][0].data.id;
  expect(create.mock.calls[1][0].data.id).toBe(key);
  expect(read).toHaveBeenCalledWith({ where: { id: key, userId: 'A' } });
  await FocusSessionService.saveSession('B', id, data);
  expect(create.mock.calls[2][0].data.id).not.toBe(key);
  await FocusSessionService.createSession('A', data);
  expect(create.mock.calls[3][0].data.id).toBeUndefined();
});

test('an account switch while sending a pending focus record cannot write to the new viewer', async () => {
  vi.mocked(prisma.focusSession.create).mockClear();
  const app = express().use(express.json()).use('/focus-sessions', router).use(errorHandler);
  const response = await request(app).put('/focus-sessions/820d0824-d839-483d-898e-228bdd31404e').send({
    accountId: 'A', startedAt: '2026-01-01T12:00:00.000Z', duration: 180, completed: true,
  });
  expect(response.status).toBe(409);
  expect(prisma.focusSession.create).not.toHaveBeenCalled();
});

test.each(['post', 'put'] as const)('%s enforces the live focus rule and writes only database fields', async method => {
  const app = express().use(express.json()).use('/focus-sessions', router).use(errorHandler);
  const endpoint = method === 'put' ? '/focus-sessions/820d0824-d839-483d-898e-228bdd31404e' : '/focus-sessions';
  const create = vi.mocked(prisma.focusSession.create).mockClear();
  const value = {
    accountId: 'B', taskId: null, startedAt: '2026-01-01T12:00:00.000Z', duration: 59, completed: false, type: 'focus',
  };
  await request(app)[method](endpoint).send(value).expect(400);
  await request(app)[method](endpoint).send({ ...value, completed: true, type: 'break' }).expect(400);
  expect(create).not.toHaveBeenCalled();

  for (const record of [{ duration: 59, completed: true }, { duration: 60, completed: false }]) {
    create.mockResolvedValueOnce({} as never);
    await request(app)[method](endpoint).send({ ...value, ...record }).expect(200);
    expect(create).toHaveBeenLastCalledWith({ data: {
      ...record, userId: 'B', taskId: null, startedAt: new Date(value.startedAt),
      id: method === 'put' ? expect.stringMatching(/^focus_/) : undefined,
    } });
  }
});
