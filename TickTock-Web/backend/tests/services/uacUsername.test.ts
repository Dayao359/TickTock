import { createHash } from 'node:crypto';
import { renameUacUsername, uacIdentity, validUsername } from '../../src/services/uacUsername';

const issuer = 'https://uac.example.test/realms/ticktock';
const email = 'member@example.test';
const user = { id: 'subject-001', email, enabled: true, emailVerified: true, username: '旧名' };
const saved = { ...user, username: '新名_a1' };
const key = createHash('sha256').update(JSON.stringify([issuer, user.id])).digest('hex');

describe('TickTock usernames', () => {
  let previousEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    previousEnv = process.env;
    process.env = { ...previousEnv, UAC_ISSUER: issuer, UAC_PROFILE_SECRET: 'test-only-secret' };
    delete process.env.UAC_ACCOUNT_BINDINGS;
    delete process.env.UAC_PROFILE_SECRET_FILE;
  });

  afterEach(() => {
    process.env = previousEnv;
    vi.restoreAllMocks();
  });

  it('counts supplementary Han characters individually and rejects punctuation and whitespace', () => {
    for (const name of ['中', 'Ab_1中文', '𠀀𠀀𠀀𠀀𠀀𠀀']) expect(validUsername(name)).toBe(true);
    for (const name of ['', '中文 名', '７', '中💙', 'abc\n', '用户-a', '一二三四五六七']) expect(validUsername(name)).toBe(false);
  });

  it('writes only the canonical username to the subject bound to the current account', async () => {
    process.env.UAC_ACCOUNT_BINDINGS = JSON.stringify({ [key]: 'existing-member' });
    const fetcher = vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'test-token' }))
      .mockResolvedValueOnce(Response.json([user]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json(saved));

    await expect(renameUacUsername({ id: 'existing-member', email }, '新名_A1')).resolves.toBe(saved.username);
    expect(fetcher.mock.calls[1][0]).toEqual(new URL(`https://uac.example.test/admin/realms/ticktock/users?email=${encodeURIComponent(email)}&exact=true&briefRepresentation=false`));
    expect(fetcher).toHaveBeenNthCalledWith(3, new URL('https://uac.example.test/admin/realms/ticktock/users/subject-001'), expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ username: saved.username }), redirect: 'error',
    }));
  });

  it('rejects a verified email match owned by a different subject without issuing a write', async () => {
    const fetcher = vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'test-token' }))
      .mockResolvedValueOnce(Response.json([{ ...user, id: 'other-subject' }]));

    await expect(renameUacUsername({ id: uacIdentity(issuer, user.id).id, email }, saved.username)).rejects.toMatchObject({ code: 'UAC_BIND' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('can retry after UAC committed the update before TickTock saved its copy', async () => {
    const fetcher = vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ access_token: 'test-token' }))
      .mockResolvedValueOnce(Response.json([saved]));

    await expect(renameUacUsername({ id: uacIdentity(issuer, user.id).id, email }, saved.username)).resolves.toBe(saved.username);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
