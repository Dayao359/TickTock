import express from 'express';
import request from 'supertest';
import { randomUUID, createHash } from 'node:crypto';
import router, { cloudKey } from '../src/routes/user/localSync';
import { errorHandler } from '../src/middleware/errorHandler';

type Row = Record<string, unknown>;
const groups = new Map<string, Row>(),
  tasks = new Map<string, Row>(),
  receipts = new Map<string, Row>(),
  images = new Map<string, Row>();
function table(rows: Map<string, Row>) {
  return {
    create: async ({ data }: { data: Row & { id: string } }) => {
      if (rows.has(data.id)) throw Error('duplicate');
      rows.set(data.id, data);
      return data;
    },
    findUnique: async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
    findFirst: async ({ where }: { where: { id: string; userId: string } }) => {
      const r = rows.get(where.id);
      return r?.userId === where.userId ? r : null;
    },
    upsert: async ({ where, create, update }: { where: { id: string }; create: Row; update: Row }) => {
      const r = rows.get(where.id);
      const next = r ? { ...r, ...update } : create;
      rows.set(where.id, next);
      return next;
    },
    deleteMany: async ({ where }: { where: { id: string; userId: string } }) => {
      if (rows.get(where.id)?.userId === where.userId) rows.delete(where.id);
    },
  };
}
const mockTx = { task: table(tasks), taskGroup: table(groups), localSyncReceipt: table(receipts) };
vi.mock('../src/prisma', () => ({
  prisma: {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(mockTx),
    localImage: {
      upsert: async ({ create }: { create: Row }) => {
        images.set(create.userId + ':' + create.id, create);
      },
      findUnique: async ({ where }: { where: { userId_id: { id: string; userId: string } } }) =>
        images.get(where.userId_id.userId + ':' + where.userId_id.id) ?? null,
    },
  },
}));
const app = express();
app.use((req, _res, next) => {
  const id = req.header('x-test-user') ?? 'alice';
  req.user = { id, email: id + '@example.com' } as NonNullable<typeof req.user>;
  next();
});
app.use(router);
app.use(errorHandler);
const create = () => ({
  account: 'alice@example.com',accountId:'alice',
  profile: randomUUID(),
  kind: 'groups',
  id: randomUUID(),
  revision: randomUUID(),
  previous: null,
  value: { label: '清单', color: '#112233' },
});
beforeEach(() => {
  groups.clear();
  tasks.clear();
  receipts.clear();
  images.clear();
});
test('a lost response can be retried without duplicating a cloud record; target is bound to signed-in account', async () => {
  const item = create();
  for (let i = 0; i < 2; i++) expect((await request(app).post('/record').send(item)).body.data.status).toBe('saved');
  expect(groups.size).toBe(1);
  expect(receipts.size).toBe(1);
  expect((await request(app).post('/record').set('x-test-user', 'bob').send(item)).status).toBe(409);
  await request(app)
    .post('/record')
    .set('x-test-user', 'bob')
    .send({ ...item, account: 'bob@example.com',accountId:'bob' })
    .expect(200);
  expect(groups.size).toBe(2);
});
test('a concurrent cloud edit is preserved until an explicit choice for the current cloud revision', async () => {
  const item = create(),
    id = cloudKey('alice', item.profile, 'groups', item.id);
  await request(app).post('/record').send(item);
  const old = groups.get(id)!;
  groups.set(id, { ...old, label: '云端修改' });
  const update = {
    ...item,
    previous: item.revision,
    revision: randomUUID(),
    value: { ...item.value, label: '本地修改' },
  };
  const conflict = (await request(app).post('/record').send(update)).body.data;
  expect(conflict.status).toBe('conflict');
  expect(groups.get(id)?.label).toBe('云端修改');
  groups.set(id, { ...old, label: '第二次修改' });
  const stale = (
    await request(app)
      .post('/record')
      .send({ ...update, resolution: { choice: 'local', digest: conflict.digest } })
  ).body.data;
  expect(stale.status).toBe('conflict');
  expect(stale.digest).not.toBe(conflict.digest);
  await request(app)
    .post('/record')
    .send({ ...update, resolution: { choice: 'cloud', digest: stale.digest } })
    .expect(200);
  expect(groups.get(id)?.label).toBe('第二次修改');
  const remove = { ...update, previous: update.revision, revision: randomUUID(), value: null };
  expect((await request(app).post('/record').send(update)).body.data.status).toBe('saved');
  const deletion = (await request(app).post('/record').send(remove)).body.data;
  expect(deletion.status).toBe('conflict');
  expect(groups.get(id)?.label).toBe('第二次修改');
  await request(app).post('/record').send({ ...remove, resolution: { choice: 'local', digest: deletion.digest } }).expect(200);
  expect(groups.size).toBe(0);
  const restore = (await request(app).post('/record').send(item)).body.data;
  expect(restore.status).toBe('conflict');
  expect(groups.size).toBe(0);
});
test.each(['restore', 'ungroup'] as const)('missing parent group can be resolved with %s and replayed', async (choice) => {
  const group = create();
  await request(app).post('/record').send(group).expect(200);
  const groupId = cloudKey('alice', group.profile, 'groups', group.id);
  groups.delete(groupId);
  const task = { ...group, kind: 'tasks', id: randomUUID(), revision: randomUUID(),
    value: { title: '离线任务', createdAt: new Date().toISOString(), sourceId: null,
      groupId: group.id, deletedAt: null, date: '', subtasks: [] } };
  const missing = await request(app).post('/record').send(task).expect(409);
  expect(missing.body.error.code).toBe('SYNC_GROUP_MISSING');
  expect(tasks.size).toBe(0);
  expect(receipts.size).toBe(1);
  const missingGroup = choice === 'restore' ? { choice, group: group.value, revision: group.revision } : { choice };
  await request(app).post('/record').send({ ...task, missingGroup }).expect(200);
  expect((await request(app).post('/record').send(task)).body.data.status).toBe('saved');
  expect(tasks.size).toBe(1);
  expect([...tasks.values()][0].groupId).toBe(choice === 'restore' ? groupId : null);
  expect(groups.has(groupId)).toBe(choice === 'restore');
  if (choice === 'restore') {
    const updated = { ...group, previous: group.revision, revision: randomUUID(), value: { ...group.value, label: '新名称' } };
    expect((await request(app).post('/record').send(updated)).body.data.status).toBe('saved');
  }
});
test('invalid record is rejected and stored pictures are private to the target account', async () => {
  await request(app)
    .post('/record')
    .send({ ...create(), value: { label: '', color: '' } })
    .expect(400);
  expect(groups.size).toBe(0);
  const bytes = Buffer.from('89504e470d0a1a0a00000000', 'hex'),
    base64 = bytes.toString('base64'),
    id = createHash('sha256').update(base64).digest('hex');
  await request(app)
    .put('/images/' + id)
    .send({ account: 'alice@example.com',accountId:'alice', mime: 'image/png', base64 })
    .expect(200);
  await request(app)
    .get('/images/' + id)
    .expect(200);
  await request(app)
    .get('/images/' + id)
    .set('x-test-user', 'bob')
    .expect(404);
});
