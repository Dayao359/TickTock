import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const load = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../', import.meta.url));

test('Expo Router can round-trip Unicode and repeated parameters using the updated decoder', () => {
  const fromRouter = createRequire(load.resolve('expo-router'));
  const query = fromRouter('query-string');
  const decoded = query.parse(query.stringify({ tag: ['任务', 'A&B'] }));
  assert.deepEqual(decoded.tag, ['任务', 'A&B']);
});

test('the SVG selector library accepts the new CSS parser', () => {
  const fromSvg = createRequire(load.resolve('react-native-svg'));
  const { is } = fromSvg('css-select');
  const node = { type: 'tag', name: 'path', attribs: { class: 'dial' }, children: [] };
  assert.equal(is(node, 'path.dial'), true);
  assert.equal(is(node, 'path.other'), false);
});

test('the installed Expo CLI validates devtools declarations with the new schema library', () => {
  const fromExpo = createRequire(load.resolve('expo/package.json'));
  const cli = dirname(fromExpo.resolve('@expo/cli/package.json'));
  const { PluginSchema } = load(join(cli, 'build/src/start/server/DevToolsPlugin.schema.js'));
  assert.equal(PluginSchema.safeParse({ packageName: 'fixture', packageRoot: root }).success, true);
  assert.equal(PluginSchema.safeParse({ packageName: '' }).success, false);
});

test('Jest path diagnostics, instrumentation and RN codegen retain their glob methods', async () => {
  const { findSiblingsWithFileExtension } = load(join(dirname(load.resolve('jest-runtime')), 'helpers.js'));
  assert.match(findSiblingsWithFileExtension(['ts'], join(root, 'index.ts'), './index'), /index\.ts/);
  const fromBabel = createRequire(load.resolve('babel-plugin-istanbul'));
  const TestExclude = fromBabel('test-exclude');
  const files = new TestExclude({ cwd: join(root, 'src/shared/config'), extension: ['.ts'] });
  assert.ok(files.globSync().includes('server.ts'));
  assert.ok((await files.glob()).includes('server.ts'));
  const fromCodegen = createRequire(load.resolve('@react-native/codegen/package.json'));
  assert.deepEqual(fromCodegen('glob').sync('index.ts', { cwd: root }), ['index.ts']);
});

test('the developer launcher still receives a callback function without starting a browser', () => {
  const { Launcher } = load('chromium-edge-launcher');
  const launcher = new Launcher();
  assert.equal(typeof launcher.rimraf, 'function');
  assert.match(launcher.rimraf.name, /Callbackified$/);
});
