import request from 'supertest';
import { createApp } from '../src/app';
import { WORK_CALENDARS } from '../src/utils/workCalendar';
import { prisma } from '../src/prisma';

vi.mock('../src/prisma', () => ({ prisma: { $queryRaw: vi.fn() } }));

it('serves the same work calendars used for task scheduling without authentication', async () => {
  const { app } = createApp();
  const res = await request(app).get('/api/v1/work-calendar').expect(200);
  expect(res.body).toEqual({ calendars: WORK_CALENDARS, completionRepeat: true, repeatUndoPolicy: true });
  expect(res.headers['cache-control']).toMatch(/public/);
});

describe('GET /api/v1/health', () => {
  it('returns health payload', async () => {
    const { app } = createApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(typeof res.body.data.timestamp).toBe('string');
  });
});

describe('GET /api/v1/ready', () => {
  it('checks MySQL and hides failure details', async () => {
    const { app } = createApp();
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('sensitive'));
    const ok = await request(app).get('/api/v1/ready').expect(200);
    expect(ok.body.data.status).toBe('ready');
    const unavailable = await request(app).get('/api/v1/ready').expect(503);
    expect(unavailable.text).not.toContain('sensitive');
    expect(unavailable.headers['cache-control']).toBe('no-store');
  });
});
