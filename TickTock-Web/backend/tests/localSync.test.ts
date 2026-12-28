import express from 'express';
import request from 'supertest';
import { randomUUID, createHash } from 'node:crypto';
import router, { cloudKey } from '../src/routes/user/localSync';
import { errorHandler } from '../src/middleware/errorHandler';

type Row = Record<string, unknown>;
const groups = new Map<string, Row>(),
  tasks = new Map<string, Row>(),
  sessions = new Map<string, Row>(),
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
const empty = { findMany: async () => [] };
const mockTx = {
  task: { ...table(tasks), findMany: async () => [...tasks.values()].map(t => ({ ...t, createdAt: new Date(String(t.createdAt)) })) },
  taskGroup: { ...table(groups), findMany: async () => [...groups.values()] },
  localSyncReceipt: table(receipts),
  focusSession: {
    ...table(sessions),
    findMany: async () => [...sessions.values()].map(s => ({ ...s, startedAt: new Date(String(s.startedAt)) })),
  },
  countdownEvent: empty, habitCard: empty, appNotification: empty,
  user: { findUniqueOrThrow: async () => ({ name: 'Alice', avatar: null }) },
};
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
  sessions.clear();
  receipts.clear();
  images.clear();
});
test('sync preserves an adjusted schedule through old clients and account backup round trips', async () => {
  const fields = { legalWorkday: true, restPolicy: 'previous', repeatMonth: 1 };
  const value = { title: '年报', date: '2026-12-31', repeat: 'YEARLY', repeatAnchor: 1,
    createdAt: new Date().toISOString(), sourceId: null, groupId: null, deletedAt: null, subtasks: [] };
  const item = { ...create(), kind: 'tasks', value: { ...value, ...fields } };
  const id = cloudKey('alice', item.profile, 'tasks', item.id);
  await request(app).post('/record').send(item).expect(200);
  expect(tasks.get(id)).toMatchObject(fields);
  const oldEdit = { ...item, revision: randomUUID(), previous: item.revision, value: { ...value, title: '新年报' } };
  await request(app).post('/record').send(oldEdit).expect(200);
  expect(tasks.get(id)).toMatchObject({ title: '新年报', ...fields });

  const snapshot = (await request(app).get('/backup').expect(200)).body.data;
  expect(snapshot.records[0].value).toMatchObject(fields);
  tasks.clear();
  const { stamp } = (await request(app).get('/backup').expect(200)).body.data;
  await request(app).post('/backup').send({ ...snapshot, stamp, requestId: randomUUID() }).expect(200);
  expect([...tasks.values()][0]).toMatchObject({ repeatAnchor: 1, ...fields });
});

test('task update commands never enter offline record writes', async () => {
  const value = {
    title: '离线任务', date: '2026-10-09', repeat: 'DAILY', completed: false, createdAt: new Date().toISOString(),
    sourceId: null, groupId: null, deletedAt: null, subtasks: [],
    keepNextOccurrence: true, undoRepeat: { id: 'child', createdAt: new Date().toISOString() },
  };
  const item = { ...create(), kind: 'tasks', value };
  await request(app).post('/record').send(item).expect(200);
  const row = tasks.get(cloudKey('alice', item.profile, 'tasks', item.id));
  expect(row).toMatchObject({ title: value.title, completed: false });
  expect(row).not.toHaveProperty('undoRepeat');
  expect(row).not.toHaveProperty('keepNextOccurrence');
});

test('new default fields do not invalidate old receipts, while changed preferences still cause a conflict', async () => {
  const value = { title: '旧任务', date: '2026-10-09', repeat: 'WEEKDAY',
    createdAt: new Date().toISOString(), sourceId: null, groupId: null, deletedAt: null, subtasks: [] };
  const item = { ...create(), kind: 'tasks', value };
  const id = cloudKey('alice', item.profile, 'tasks', item.id);
  await request(app).post('/record').send(item).expect(200);
  expect(tasks.get(id)).toMatchObject({ legalWorkday: false, restPolicy: 'none', repeatMonth: null });
  const legacy = { ...tasks.get(id) };
  for (const field of ['legalWorkday', 'restPolicy', 'repeatMonth', 'repeatDays', 'repeatAnchor', 'scheduleZone',
    'repeatUnit', 'repeatInterval', 'completedAt', 'repeatPristine', 'repeatChildId'])
    delete legacy[field];
  expect(receipts.get(id)?.digest).toBe(createHash('sha256').update(JSON.stringify(legacy)).digest('hex'));
  tasks.set(id, { ...tasks.get(id), legalWorkday: true });
  const update = { ...item, previous: item.revision, revision: randomUUID() };
  expect((await request(app).post('/record').send(update)).body.data.status).toBe('conflict');
});

test('offline completion and its child use stable cloud ids and survive account backup restore', async () => {
  const profile = '151e1c12-cafa-4c42-8287-24ea7fe1cc1f';
  const source = 'fe034f29-7497-4be3-a5d6-5278f96aedc3';
  const child = 'efed0bf5-0ec3-8d6b-819a-f94605509a46';
  const schedule = { repeat: 'COMPLETION', repeatUnit: 'month', repeatInterval: 2, restPolicy: 'next' };
  const common = { title: '换滤芯', createdAt: '2026-12-01T00:00:00.000Z', groupId: null, deletedAt: null, subtasks: [], ...schedule };
  const completedAt = '2026-12-21T16:15:00.000Z';
  const parent = { ...create(), kind: 'tasks', profile, id: source, value: {
    ...common, date: '2026-12-18', sourceId: null, completed: true, completedAt,
  } };
  await request(app).post('/record').send({ ...parent, value: { ...parent.value, completedAt: 'invalid' } }).expect(400);
  await request(app).post('/record').send(parent).expect(200);
  const sourceId = cloudKey('alice', profile, 'tasks', source);
  const childId = cloudKey('alice', profile, 'tasks', child);
  expect(tasks.get(sourceId)).toMatchObject({ ...schedule, completedAt: new Date(completedAt), repeatChildId: childId });
  const next = { ...create(), kind: 'tasks', profile, id: child, value: {
    ...common, date: '2027-02-22', sourceId: source, completed: false, completedAt: null, repeatPristine: true,
  } };
  for (let i = 0; i < 2; i++) await request(app).post('/record').send(next).expect(200);
  expect(tasks.size).toBe(2);
  expect(tasks.get(childId)).toMatchObject({ ...schedule, sourceId, repeatPristine: true });
  const snapshot = (await request(app).get('/backup').expect(200)).body.data;
  expect(snapshot.records[0].value).toMatchObject({ ...schedule, completedAt });
  tasks.clear();
  const { stamp } = (await request(app).get('/backup').expect(200)).body.data;
  await request(app).post('/backup').send({ ...snapshot, stamp, requestId: randomUUID() }).expect(200);
  const [restoredParent, restoredChild] = [...tasks.values()];
  expect(restoredParent).toMatchObject({ ...schedule, completedAt: new Date(completedAt) });
  expect(restoredChild).toMatchObject({ ...schedule, sourceId: restoredParent.id, repeatPristine: true });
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

test('local sync and account backups preserve legacy short sessions, linked tasks and long timers', async () => {
  const task = { ...create(), kind: 'tasks', value: {
    title: 'Read', date: '', createdAt: new Date().toISOString(), sourceId: null, groupId: null, deletedAt: null, subtasks: [],
  } };
  await request(app).post('/record').send(task).expect(200);
  const fields = { startedAt: '2026-01-01T12:00:00.000Z', duration: 59, completed: false };
  const item = { ...create(), profile: task.profile, kind: 'focus-sessions', value: { ...fields, taskId: task.id } };
  await request(app).post('/record').send(item).expect(200);
  const id = cloudKey('alice', item.profile, 'focus-sessions', item.id);
  const taskId = cloudKey('alice', item.profile, 'tasks', task.id);
  expect(sessions.get(id)).toEqual({ ...fields, id, userId: 'alice', taskId });

  const long = { ...fields, duration: 90_001, taskId: null };
  await request(app).post('/record').send({
    ...create(), kind: 'focus-sessions', value: { ...long, type: 'focus' },
  }).expect(200);
  expect([...sessions.values()][1]).toEqual({ ...long, id: expect.any(String), userId: 'alice' });

  const snapshot = (await request(app).get('/backup').expect(200)).body.data;
  tasks.clear();
  sessions.clear();
  const { stamp } = (await request(app).get('/backup').expect(200)).body.data;
  const packet = { ...snapshot, stamp, requestId: randomUUID() };
  await request(app).post('/backup').send(packet).expect(200);
  await request(app).post('/backup').send(packet).expect(200);
  expect(sessions.size).toBe(2);
  expect([...sessions.values()][0]).toEqual({ ...fields, id: expect.any(String), userId: 'alice', taskId: [...tasks.keys()][0] });
  expect((await request(app).get('/backup').expect(200)).body.data.records).toEqual(snapshot.records);
});

test('invalid or break records cannot replace an existing focus session via sync', async () => {
  const value = { startedAt: '2026-01-01T12:00:00.000Z', duration: 60, completed: true, taskId: null };
  const item = { ...create(), kind: 'focus-sessions', value };
  await request(app).post('/record').send(item).expect(200);
  const id = cloudKey('alice', item.profile, 'focus-sessions', item.id);
  for (const invalid of [{ type: 'break' }, { duration: 0 }, { taskId: 'bad-id' }, { startedAt: 'invalid' }]) {
    await request(app).post('/record').send({
      ...item, previous: item.revision, revision: randomUUID(), value: { ...value, ...invalid },
    }).expect(400);
  }
  expect(sessions.get(id)).toEqual({ ...value, id, userId: 'alice' });
  expect(receipts.get(id)?.revision).toEqual(item.revision);
});
