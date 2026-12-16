import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pluginSettingsPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)), '../..',
  'node_modules',
  '@react-native',
  'gradle-plugin',
  'settings.gradle.kts',
);

const foojayPluginPattern =
  /(id\("org\.gradle\.toolchains\.foojay-resolver-convention"\)\.version\(")([^"]+)("\))/;

let pluginSettings;

try {
  pluginSettings = await readFile(pluginSettingsPath, 'utf8');
} catch (error) {
  throw new Error(`Unable to read React Native Gradle plugin settings at ${pluginSettingsPath}`, {
    cause: error,
  });
}

const match = pluginSettings.match(foojayPluginPattern);

if (!match) {
  throw new Error(`Unable to find the Foojay resolver version in ${pluginSettingsPath}`);
}

const currentVersion = match[2];

if (currentVersion !== '0.5.0') {
  console.log(`[gradle-compat] Foojay resolver ${currentVersion} does not need the RN 0.83 patch.`);
  process.exit(0);
}

const patchedSettings = pluginSettings.replace(
  foojayPluginPattern,
  (_match, prefix, _version, suffix) => `${prefix}1.0.0${suffix}`,
);

await writeFile(pluginSettingsPath, patchedSettings, 'utf8');
console.log('[gradle-compat] Updated Foojay resolver from 0.5.0 to 1.0.0 for Gradle 9.');
