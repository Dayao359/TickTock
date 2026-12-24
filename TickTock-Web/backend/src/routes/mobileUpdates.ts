import { Router, type Response as HttpResponse } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { unzipSync } from 'fflate';

const router = Router();
type Platform = 'android' | 'ios';
const archiveName = (platform: Platform) => `ticktock-${platform}-ota.zip`;
const apkName = /^ticktock-android-[1-9]\d{0,9}\.apk$/;
const maxArchiveBytes = 64 * 1024 * 1024;
type Attachment = { name: string; browser_download_url: string };
type Release = { id: number; tag_name: string; body: string; draft: boolean; prerelease: boolean; assets: Attachment[] };
type Asset = { key: string; hash: string; contentType: string; fileExtension?: string };
type Manifest = { id: string; createdAt: string; runtimeVersion: string; launchAsset: Asset; assets: Asset[] };
type Bundle = {
  release: Release;
  build: number;
  version: string;
  manifest: Manifest;
  files: Record<string, Uint8Array>;
};

// Both addresses belong to the deployment. A copy without them must stay offline.
function updatesEnabled() {
  return Boolean(process.env.MOBILE_GITEA_REPO_URL?.trim() && process.env.MOBILE_UPDATES_PUBLIC_URL?.trim());
}

function repoUrl() {
  const url = process.env.MOBILE_GITEA_REPO_URL!.trim();
  return new URL(url.replace(/\/+$/, ''));
}

async function upstream(url: URL, timeout = 15000, apk?: { headers: Record<string, string>; method: 'GET' | 'HEAD'; signal: AbortSignal }) {
  const repo = repoUrl();
  if (url.origin !== repo.origin) throw new Error('Unexpected Gitea origin');
  const token = process.env.MOBILE_GITEA_READ_TOKEN;
  const response = await fetch(url, {
    method: apk?.method,
    headers: { ...apk?.headers, ...(token ? { Authorization: 'token ' + token } : {}) },
    signal: apk?.signal ?? AbortSignal.timeout(timeout),
  });
  if (!response.ok && !(apk && (response.status === 416 || response.status === 412))) {
    await response.body?.cancel();
    throw new Error('Gitea request failed: ' + response.status);
  }
  return response;
}

function endpoint(path: string) {
  const repo = repoUrl();
  // Configuration uses Gitea's repository API URL, including any installation prefix.
  return new URL(repo.href + '/releases' + path);
}

// Newest stable matching release. The same repository can publish web and native releases.
async function findAttachment(matches: (asset: Attachment) => boolean) {
  for (let page = 1; ; page++) {
    const response = await upstream(endpoint('?limit=30&page=' + page));
    const rows: Release[] = await response.json();
    for (const release of rows) {
      if (release.draft || release.prerelease) continue;
      const asset = release.assets?.find(matches);
      if (asset) return { release, asset };
    }
    if (!rows.length || (!response.headers.get('link')?.includes('rel="next"') && rows.length < 30)) return null;
  }
}

const latest = new Map<Platform, { result: ReturnType<typeof findAttachment>; expires: number }>();
function current(platform: Platform) {
  const cached = latest.get(platform);
  if (cached && Date.now() < cached.expires) return cached.result;
  const result = findAttachment(asset => asset.name === archiveName(platform)).catch((error) => {
    if (latest.get(platform)?.result === result) latest.delete(platform);
    throw error;
  });
  latest.set(platform, { result, expires: Date.now() + 15000 });
  return result;
}

async function readBundle(release: Release, attachment: Attachment): Promise<Bundle> {
  const response = await upstream(new URL(attachment.browser_download_url), 60000);
  if (!response.body || Number(response.headers.get('content-length')) > maxArchiveBytes)
    throw new Error('Invalid update archive');
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxArchiveBytes) {
      await reader.cancel();
      throw new Error('Archive too large');
    }
    parts.push(value);
  }
  let expanded = 0;
  const files = unzipSync(Buffer.concat(parts), {
    filter(entry) {
      expanded += entry.originalSize;
      if (expanded > 128 * 1024 * 1024) throw new Error('Archive too large');
      return entry.name === 'release.json' || /^assets\/[\w-]{43}$/.test(entry.name);
    },
  });
  const metadata = JSON.parse(Buffer.from(files['release.json']).toString());
  // Android archives released before platform tagging have no platform field.
  if (attachment.name !== archiveName(metadata.platform ?? 'android')) throw new Error('Mismatched update platform');
  const { version, build, manifest } = metadata as Bundle;
  if (
    !Number.isSafeInteger(build) ||
    build <= 0 ||
    typeof version !== 'string' ||
    manifest.runtimeVersion !== version + '(' + build + ')' ||
    !/^[0-9a-f-]{36}$/i.test(manifest.id) ||
    !Number.isFinite(Date.parse(manifest.createdAt)) ||
    ![manifest.launchAsset, ...manifest.assets].every((a) => /^[\w-]{43}$/.test(a.hash) && files['assets/' + a.hash])
  )
    throw new Error('Invalid release metadata');
  return { release, build, version, manifest, files };
}

// Keep a previous release reachable while a device finishes downloading its assets.
const bundles = new Map<string, Promise<Bundle>>();
function bundle(release: Release, asset: Attachment) {
  const key = release.id + '/' + asset.name;
  const cached = bundles.get(key);
  if (cached) return cached;
  if (bundles.size >= 4) bundles.delete(bundles.keys().next().value!);
  const pending = readBundle(release, asset).catch((error) => {
    if (bundles.get(key) === pending) bundles.delete(key);
    throw error;
  });
  bundles.set(key, pending);
  return pending;
}

function unavailable(res: HttpResponse) {
  return res.status(503).set('Cache-Control', 'no-store').json({ message: '更新发布源暂不可用' });
}

router.get(['/android', '/ios'], async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!updatesEnabled()) return res.status(204).end();
  try {
    const found = await current(/^\/ios\/?$/i.test(req.path) ? 'ios' : 'android');
    if (!found) return res.status(204).end();
    const { version, build, manifest } = await bundle(found.release, found.asset);
    return res.json({ version, build, id: manifest.id, notes: found.release.body || '' });
  } catch {
    return unavailable(res);
  }
});

router.get('/manifest', async (req, res) => {
  res.set({
    'expo-protocol-version': '1',
    'expo-sfv-version': '0',
    'Cache-Control': 'private, no-store',
    'expo-manifest-filters': '',
    'expo-server-defined-headers': '',
    Vary: 'expo-platform, expo-runtime-version, expo-current-update-id, expo-embedded-update-id, Accept',
  });
  try {
    const platform = req.get('expo-platform');
    if (!updatesEnabled() || (platform !== 'android' && platform !== 'ios')) return res.status(204).end();
    const found = await current(platform);
    if (!found) return res.status(204).end();
    const { manifest, version, build } = await bundle(found.release, found.asset);
    const running = req.get('expo-current-update-id')?.toLowerCase();
    const embedded = req.get('expo-embedded-update-id')?.toLowerCase();
    // The Android version tag contains the APK and its companion export. Later OTAs
    // have their own release/tag, even though they target the same native runtime.
    const runningPairedApk = platform === 'android' && !!running && running === embedded
      && found.release.tag_name === 'android-v' + version
      && found.release.assets.some(asset => asset.name === 'ticktock-android-' + build + '.apk');
    if (
      manifest.runtimeVersion !== req.get('expo-runtime-version') ||
      manifest.id.toLowerCase() === running || runningPairedApk
    )
      return res.status(204).end();
    const base = process.env.MOBILE_UPDATES_PUBLIC_URL!.trim().replace(/\/+$/, '');
    const prefix = platform === 'ios' ? '/assets/ios/' : '/assets/';
    const withUrl = (asset: Asset) => ({ ...asset, url: base + prefix + found.release.id + '/' + asset.hash });
    return res.type('application/expo+json').send(
      JSON.stringify({
        ...manifest,
        launchAsset: withUrl(manifest.launchAsset),
        assets: manifest.assets.map(withUrl),
      }),
    );
  } catch {
    return unavailable(res);
  }
});

router.get(['/assets/:releaseId/:hash', '/assets/:platform/:releaseId/:hash'], async (req, res) => {
  if (!updatesEnabled()) return res.set('Cache-Control', 'no-store').sendStatus(404);
  const platform = req.params.platform ?? 'android';
  if (platform !== 'android' && platform !== 'ios') return res.sendStatus(404);
  const id = Number(req.params.releaseId);
  const hash = req.params.hash;
  if (!Number.isSafeInteger(id) || id <= 0 || typeof hash !== 'string' || !/^[\w-]{43}$/.test(hash))
    return res.sendStatus(404);
  try {
    const name = archiveName(platform);
    let item = await bundles.get(id + '/' + name);
    if (!item) {
      const release: Release = await (await upstream(endpoint('/' + id))).json();
      const attachment = release.assets?.find((a) => a.name === name);
      if (release.draft || release.prerelease || !attachment) return res.sendStatus(404);
      item = await bundle(release, attachment);
    }
    const asset = [item.manifest.launchAsset, ...item.manifest.assets].find((a) => a.hash === hash);
    if (!asset) return res.sendStatus(404);
    return res
      .set('Cache-Control', 'public, max-age=31536000, immutable')
      .type(asset.contentType)
      .send(Buffer.from(item.files['assets/' + hash]));
  } catch {
    return unavailable(res);
  }
});

router.get('/builds/:build.apk', async (req, res) => {
  if (!updatesEnabled()) return res.set('Cache-Control', 'no-store').sendStatus(404);
  const latestApk = req.params.build === 'latest';
  const filename = 'ticktock-android-' + req.params.build + '.apk';
  if (!latestApk && !apkName.test(filename)) return res.sendStatus(404);
  if (latestApk) res.set('Cache-Control', 'no-store');
  const connection = new AbortController();
  const disconnect = () => connection.abort();
  res.once('close', disconnect);
  try {
    // APK releases can differ from the latest OTA, including builds with no companion OTA.
    const found = await findAttachment(asset => latestApk ? apkName.test(asset.name) : asset.name === filename);
    if (!found) return res.sendStatus(404);
    const headers: Record<string, string> = { 'Accept-Encoding': 'identity' };
    const range = req.get('range');
    if (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) headers.Range = range;
    for (const name of ['if-match', 'if-range']) {
      const value = req.get(name);
      if (value) headers[name] = value;
    }
    // Bound connection setup, but allow a slow download to take more than five minutes.
    const timer = setTimeout(disconnect, 30000);
    const apk = await upstream(new URL(found.asset.browser_download_url), undefined, {
      method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers, signal: connection.signal,
    }).finally(() => clearTimeout(timer));
    res.status(apk.status);
    for (const name of ['content-range', 'accept-ranges', 'etag', 'last-modified']) {
      const value = apk.headers.get(name);
      if (value) res.setHeader(name, value);
    }
    if (apk.status === 412 || apk.status === 416) {
      await apk.body?.cancel();
      return res.end();
    }
    res.attachment(found.asset.name).type('application/vnd.android.package-archive');
    const length = apk.headers.get('content-length');
    if (length && /^[1-9]\d*$/.test(length) && !apk.headers.get('content-encoding')) res.setHeader('Content-Length', length);
    if (req.method === 'HEAD') return res.end();
    if (!apk.body) throw new Error('Missing APK body');
    await pipeline(Readable.fromWeb(apk.body as NodeReadableStream), res);
  } catch {
    if (!res.headersSent && !res.destroyed) return unavailable(res);
  } finally {
    res.off('close', disconnect);
  }
});
export default router;
