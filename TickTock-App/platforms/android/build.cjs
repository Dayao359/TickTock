const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(process.execPath, [path.join(__dirname, 'patch-react-native-gradle-plugin.mjs')]);
run(process.execPath, [require.resolve('expo/bin/cli'), 'prebuild', '--platform', 'android', '--no-install']);
const gradleArgs = [
  // Gradle's Expo task doesn't track versionCode. A new runtime needs a new embedded update ID.
  ':app:createReleaseUpdatesResources',
  '--rerun',
  ':app:assembleRelease',
  '-PreactNativeArchitectures=arm64-v8a',
  '-Pexpo.useLegacyPackaging=true',
  '-Pandroid.packagingOptions.pickFirsts=**/libworklets.so',
];
const android = path.join(root, 'android');
if (process.platform === 'win32') {
  run('cmd.exe', ['/d', '/c', 'gradlew.bat', ...gradleArgs], android);
} else {
  run('./gradlew', gradleArgs, android);
}
