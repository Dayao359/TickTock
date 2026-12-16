import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// These four SDK 55 toolchain consumers still import APIs from older JS
// packages. Keep their behavior while npm installs the fixed dependencies.
// Verify all versions and matching lines before changing any file.
const modules = fileURLToPath(new URL('../node_modules/', import.meta.url));
const jestGlob = {
  version: '29.7.0', dependency: 'glob', fixed: '14.0.9',
  before: "  const data = _interopRequireDefault(require('glob'));",
  after: "  const data = { default: { sync: pattern => require('glob').globSync(pattern, { windowsPathsNoEscape: process.platform === 'win32' }) } };",
};
const imports = [
  { name: 'jest-runtime', file: 'build/helpers.js', ...jestGlob },
  { name: '@jest/reporters', file: 'build/CoverageReporter.js', ...jestGlob },
  {
    name: 'query-string', version: '7.1.3', file: 'index.js',
    dependency: 'decode-uri-component', fixed: '0.5.1',
    before: "const decodeComponent = require('decode-uri-component');",
    after: "const decodeComponent = require('decode-uri-component').default;",
  },
  {
    name: 'chromium-edge-launcher', version: '0.2.0', file: 'dist/edge-launcher.js',
    dependency: 'rimraf', fixed: '6.1.4',
    before: 'const rimraf = require("rimraf");',
    after: 'const rimraf = require("node:util").callbackify(require("rimraf").rimraf);',
  },
];

function checkVersion(name, version) {
  const manifest = JSON.parse(readFileSync(resolve(modules, name, 'package.json'), 'utf8'));
  if (manifest.name !== name || manifest.version !== version) {
    throw Error(`[js-compat] Expected ${name}@${version}, found ${manifest.name}@${manifest.version}. Review the compatibility import before updating.`);
  }
}

const updates = imports.map(({ name, version, file, dependency, fixed, before, after }) => {
  checkVersion(name, version);
  checkVersion(dependency, fixed);
  const path = resolve(modules, name, file);
  const resolved = createRequire(path).resolve(dependency);
  if (!resolved.startsWith(resolve(modules, dependency) + sep)) {
    throw Error(`[js-compat] Unexpected ${dependency} resolution in ${name}/${file}. Review the npm dependency tree.`);
  }
  const source = readFileSync(path, 'utf8');
  const lines = source.split(/\r?\n/);
  const matches = lines.filter(line => line === before || line === after);
  if (matches.length !== 1) {
    throw Error(`[js-compat] Unexpected import in ${name}@${version}/${file}. Review the compatibility import.`);
  }
  return matches[0] === after ? null : { path, source: source.replace(before, after) };
});
for (const update of updates) {
  if (update) writeFileSync(update.path, update.source);
}
console.log(`[js-compat] Verified ${imports.length} imports, updated ${updates.filter(Boolean).length}.`);
