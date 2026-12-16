import { defineConfig } from 'eslint/config';
import expoConfig from 'eslint-config-expo/flat.js';

export default defineConfig([
  expoConfig,
  {
    ignores: ['node_modules/', 'dist/', 'android/', 'ios/', 'platforms/android/legacy/', '.expo/', 'coverage/'],
  },
  {
    files: ['platforms/**/*.cjs'],
    languageOptions: { globals: { __dirname: 'readonly' } },
  },
  {
    rules: {
      // 保留现有调试日志，后续可逐步收紧
      'no-console': 'off',
    },
  },
]);
