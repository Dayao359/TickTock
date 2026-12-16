import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
    // 全局忽略
    { ignores: ['dist/', 'node_modules/'] },

    // 基础规则
    js.configs.recommended,
    ...tseslint.configs.recommended,

    // React + TypeScript 配置
    {
        files: ['src/**/*.{ts,tsx}'],
        plugins: {
            'react-hooks': reactHooks,
            'react-refresh': reactRefresh,
        },
        languageOptions: {
            globals: {
                ...globals.browser,
            },
        },
        rules: {
            // React Hooks 规则
            ...reactHooks.configs.recommended.rules,
            // React Refresh — 只允许组件导出
            'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
            // TypeScript 宽松规则（逐步收紧）
            '@typescript-eslint/no-explicit-any': 'warn',
            '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
            '@typescript-eslint/no-non-null-assertion': 'off',
        },
    },

    // 关闭与 Prettier 冲突的规则
    eslintConfigPrettier,
);
