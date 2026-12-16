import { execFileSync } from 'node:child_process';

// Expo reads app.config.js in Node. Bypass the Jest Expo transform, which can inline
// EXPO_PUBLIC_* at compile time before a test supplies its build environment.
function resolveConfig(updatesBase?: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, EXPO_PUBLIC_API_BASE_URL: 'https://sync.example.test/api/v1' };
  if (updatesBase === undefined) delete env.EXPO_PUBLIC_MOBILE_UPDATES_URL;
  else env.EXPO_PUBLIC_MOBILE_UPDATES_URL = updatesBase;

  const script = 'const config = require(process.argv[2]).expo;' +
    'process.stdout.write(JSON.stringify(require(process.argv[1])({config})));';
  const output = execFileSync(process.execPath, [
    '-e', script, require.resolve('../../../app.config.js'), require.resolve('../../../app.json'),
  ], { env, encoding: 'utf8', stdio: 'pipe' });
  return JSON.parse(output);
}

it('keeps native updates disabled even when an API has been configured', () => {
  const config = resolveConfig();
  expect(config.updates.enabled).toBe(false);
  expect(config.updates.url).toBeUndefined();
  expect(config.extra.mobileUpdatesUrl).toBe('');
  expect(config.android.blockedPermissions).toContain('android.permission.REQUEST_INSTALL_PACKAGES');
});

it('uses only the explicitly configured update service for both the native manifest and the app', () => {
  const base = 'https://updates.example.test/api/v1/mobile-updates';
  const config = resolveConfig(base + '/');
  expect(config.updates).toMatchObject({ enabled: true, url: base + '/manifest', checkAutomatically: 'NEVER' });
  expect(config.extra.mobileUpdatesUrl).toBe(base);
  expect(config.android.blockedPermissions).not.toContain('android.permission.REQUEST_INSTALL_PACKAGES');
});

it('rejects an unencrypted remote update URL', () => {
  expect(() => resolveConfig('http://updates.example.test')).toThrow('EXPO_PUBLIC_MOBILE_UPDATES_URL');
});
