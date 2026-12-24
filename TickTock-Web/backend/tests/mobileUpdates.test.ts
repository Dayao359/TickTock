import express from 'express';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';

const publicUrl = 'https://updates.example.test/api/v1/mobile-updates';
const gitea = 'https://git.example.test';
const id = 'a242cd12-2ba2-4399-a191-f21ae2bc8240';
const data = Buffer.from('example bundle');
const hash = createHash('sha256').update(data).digest('base64url');
const meta = {
  version: '1.0.1',
  build: 2,
  manifest: {
    id,
    runtimeVersion: '1.0.1(2)',
    createdAt: '2026-11-30T00:00:00Z',
    launchAsset: { key: 'bundle', hash, contentType: 'application/javascript' },
    assets: [],
    metadata: {},
    extra: {},
  },
};
const archive = Buffer.from(zipSync({ 'release.json': strToU8(JSON.stringify(meta)), ['assets/' + hash]: data }));
const iosData = Buffer.from('iOS bundle');
const iosHash = createHash('sha256').update(iosData).digest('base64url');
const iosId = 'bd966af5-24e1-4f1f-9b74-180c14e3920b';
const iosMeta = {
  ...meta, platform: 'ios',
  manifest: { ...meta.manifest, id: iosId, launchAsset: { ...meta.manifest.launchAsset, hash: iosHash } },
};
const iosArchive = Buffer.from(zipSync({
  'release.json': strToU8(JSON.stringify(iosMeta)), ['assets/' + iosHash]: iosData,
}));
const stable = {
  id: 7,
  tag_name: 'android-v1.0.1',
  body: '设置改进',
  prerelease: false,
  draft: false,
  assets: [
    { name: 'ticktock-android-ota.zip', browser_download_url: gitea + '/files/bundle' },
    { name: 'ticktock-ios-ota.zip', browser_download_url: gitea + '/files/ios' },
    { name: 'ticktock-android-2.apk', browser_download_url: gitea + '/files/apk' },
  ],
};
const originalEnv = { repo: process.env.MOBILE_GITEA_REPO_URL, url: process.env.MOBILE_UPDATES_PUBLIC_URL };
let app: express.Express;

beforeEach(async () => {
  vi.resetModules();
  process.env.MOBILE_GITEA_REPO_URL = gitea + '/api/v1/repos/example/app';
  process.env.MOBILE_UPDATES_PUBLIC_URL = publicUrl;
  app = express().use('/u', (await import('../src/routes/mobileUpdates')).default);
  vi.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (url.includes('/releases?')) return Response.json([{ ...stable, id: 8, draft: true }, stable]);
    if (url.endsWith('/releases/7')) return Response.json(stable);
    if (url.endsWith('/files/ios')) return new Response(iosArchive);
    if (url.endsWith('/files/bundle')) return new Response(archive);
    if (url.endsWith('/files/apk')) {
      const headers = { ETag: '"apk-v2"', 'Accept-Ranges': 'bytes' };
      const range = new Headers(init?.headers).get('range');
      if (range === 'bytes=1-2') return new Response('PK', {
        status: 206, headers: { ...headers, 'Content-Range': 'bytes 1-2/3', 'Content-Length': '2' },
      });
      if (range === 'bytes=3-') return new Response(null, {
        status: 416, headers: { ...headers, 'Content-Range': 'bytes */3' },
      });
      return new Response(init?.method === 'HEAD' ? null : 'APK', { headers: { ...headers, 'Content-Length': '3' } });
    }
    return new Response(null, { status: 404 });
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalEnv.repo) process.env.MOBILE_GITEA_REPO_URL = originalEnv.repo;
  else delete process.env.MOBILE_GITEA_REPO_URL;
  if (originalEnv.url) process.env.MOBILE_UPDATES_PUBLIC_URL = originalEnv.url;
  else delete process.env.MOBILE_UPDATES_PUBLIC_URL;
});

it.each(['MOBILE_GITEA_REPO_URL', 'MOBILE_UPDATES_PUBLIC_URL'])(
  'makes no upstream requests when %s is missing or blank',
  async (key) => {
    delete process.env[key];
    await request(app).get('/u/android').expect(204);
    await request(app).get('/u/ios').expect(204);
    await request(app).get('/u/manifest').set('expo-platform', 'android')
      .set('expo-runtime-version', meta.manifest.runtimeVersion).expect(204).expect('expo-protocol-version', '1');
    await request(app).get('/u/builds/2.apk').expect(404);
    await request(app).get('/u/assets/7/' + hash).expect(404);
    process.env[key] = '   ';
    await request(app).get('/u/ios').expect(204);
    expect(fetch).not.toHaveBeenCalled();
  },
);

it('serves the stable build, compatible manifest and immutable matching launch asset', async () => {
  await request(app).get('/u/android').expect(200, { version: '1.0.1', build: 2, id, notes: '设置改进' });
  const r = await request(app)
    .get('/u/manifest')
    .set('expo-platform', 'android')
    .set('expo-runtime-version', '1.0.1(2)')
    .expect(200)
    .expect('expo-protocol-version', '1');
  expect(JSON.parse(r.text).launchAsset.url).toBe(publicUrl + '/assets/7/' + hash);
  const asset = await request(app)
    .get('/u/assets/7/' + hash)
    .expect(200);
  expect(asset.text).toBe(data.toString());
});

it('skips incompatible runtimes and an already-running update, and offers the native APK', async () => {
  for (const [runtime, current] of [
    ['1.0.0(1)', ''],
    ['1.0.1(2)', id],
  ]) {
    await request(app)
      .get('/u/manifest')
      .set('expo-platform', 'android')
      .set('expo-runtime-version', runtime)
      .set('expo-current-update-id', current)
      .expect(204);
  }
  await request(app)
    .get('/u/builds/2.apk')
    .expect(200)
    .expect('Content-Disposition', /ticktock-android-2\.apk/);
  await request(app).get('/u/builds/1.apk').expect(404);
});

const embedded = '57891cbe-fc6d-4b4e-a5eb-265489f6ab9b';
function androidManifest(current: string) {
  return request(app).get('/u/manifest')
    .set('expo-platform', 'android').set('expo-runtime-version', meta.manifest.runtimeVersion)
    .set('expo-current-update-id', current.toUpperCase()).set('expo-embedded-update-id', embedded);
}

it('skips the companion OTA when running the release APK or the OTA itself', async () => {
  await androidManifest(embedded).expect(204).expect('Vary', /expo-embedded-update-id/i);
  await androidManifest(id).expect(204);
  await androidManifest('fc666a43-c44e-45a0-b283-4109b9942a08').expect(200);
});

it('continues offering a later hotfix to the embedded APK of the same version', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json([{ ...stable, tag_name: 'android-v1.0.1-ota.1' }]));
  await androidManifest(embedded).expect(200);
});

it('finds the latest stable APK across pages independently of web, iOS and OTA releases', async () => {
  const apk = stable.assets[2];
  vi.mocked(fetch).mockResolvedValueOnce(Response.json([
    { ...stable, draft: true },
    { ...stable, prerelease: true },
    { ...stable, assets: stable.assets.slice(0, 2) },
    { ...stable, assets: [{ ...apk, name: 'ticktock-web.zip' }, { ...apk, name: 'ticktock-android-0.apk' }] },
  ], { headers: { Link: '<next>; rel="next"' } })).mockResolvedValueOnce(Response.json([
    { ...stable, assets: [{ ...apk, name: 'ticktock-android-3.apk' }] }, stable,
  ]));
  await request(app).get('/u/builds/latest.apk').set('Range', 'bytes=1-2')
    .expect(206).expect('Cache-Control', 'no-store').expect('Content-Range', 'bytes 1-2/3')
    .expect('Content-Disposition', /ticktock-android-3\.apk/);
  expect(fetch).toHaveBeenCalledTimes(3);

  // The next request must resolve the channel again, including after a release is withdrawn.
  await request(app).head('/u/builds/latest.apk').expect(200).expect('Cache-Control', 'no-store')
    .expect('Content-Disposition', /ticktock-android-2\.apk/).expect('Content-Length', '3');
  expect(fetch).toHaveBeenLastCalledWith(new URL(gitea + '/files/apk'), expect.objectContaining({ method: 'HEAD' }));
});

it('does not cache a missing APK or expose an upstream failure', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json([{ ...stable, assets: stable.assets.slice(0, 2) }]));
  await request(app).get('/u/builds/latest.apk').expect(404).expect('Cache-Control', 'no-store');
  vi.mocked(fetch).mockRejectedValueOnce(new Error('private upstream error'));
  await request(app).get('/u/builds/latest.apk').expect(503, { message: '更新发布源暂不可用' });
});

it('resumes an APK download with the original bytes and validators', async () => {
  const result = await request(app).get('/u/builds/2.apk')
    .set('Range', 'bytes=1-2').set('If-Match', '"apk-v2"')
    .expect(206).expect('Content-Length', '2').expect('Content-Range', 'bytes 1-2/3')
    .expect('ETag', '"apk-v2"').expect('Accept-Ranges', 'bytes');
  expect(result.text).toBe('PK');
  expect(fetch).toHaveBeenCalledWith(new URL(gitea + '/files/apk'), expect.objectContaining({
    method: 'GET',
    headers: expect.objectContaining({ Range: 'bytes=1-2', 'if-match': '"apk-v2"', 'Accept-Encoding': 'identity' }),
  }));
  await request(app).get('/u/builds/2.apk').set('Range', 'bytes=3-')
    .expect(416).expect('Content-Range', 'bytes */3');
  await request(app).head('/u/builds/2.apk').expect(200).expect('Content-Length', '3').expect('ETag', '"apk-v2"');
  expect(fetch).toHaveBeenLastCalledWith(new URL(gitea + '/files/apk'), expect.objectContaining({ method: 'HEAD' }));
});

it('distinguishes an empty channel from an unreachable source', async () => {
  vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
  await request(app).get('/u/android').expect(503);
  vi.mocked(fetch).mockResolvedValueOnce(Response.json([]));
  await request(app).get('/u/android').expect(204);
});

it('isolates both platform attachments on one release, including cold asset downloads', async () => {
  await request(app).get('/u/assets/ios/7/' + iosHash).expect(200, iosData.toString());
  await request(app).get('/u/android').expect(200, { version: meta.version, build: meta.build, id, notes: stable.body });
  await request(app).get('/u/ios').expect(200, { version: meta.version, build: meta.build, id: iosId, notes: stable.body });
  const manifest = await request(app).get('/u/manifest')
    .set('expo-platform', 'ios').set('expo-runtime-version', meta.manifest.runtimeVersion).expect(200);
  expect(JSON.parse(manifest.text).launchAsset.url).toBe(publicUrl + '/assets/ios/7/' + iosHash);
  await request(app).get('/u/assets/ios/7/' + hash).expect(404);
  await request(app).get('/u/assets/7/' + iosHash).expect(404);
  await request(app).get('/u/manifest').set('expo-platform', 'ios').set('expo-runtime-version', '1.0.3(1)').expect(204);
  await request(app).get('/u/manifest').set('expo-platform', 'ios').set('expo-runtime-version', meta.manifest.runtimeVersion)
    .set('expo-current-update-id', iosId).expect(204);
});
