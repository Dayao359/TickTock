import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
    // 全局忽略
    { ignores: ['dist/', 'node_modules/', '*.js'] },

    // 基础规则
    js.configs.recommended,
    ...tseslint.configs.recommended,

    // TypeScript 文件配置
    {
        files: ['src/**/*.ts'],
        languageOptions: {
            globals: {
                ...globals.node,
            },
        },
        rules: {
            // 允许 any（后端代码中有不少 any，逐步收紧）
            '@typescript-eslint/no-explicit-any': 'warn',
            // 允许 unused vars 以 _ 开头
            '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
            // 允许 require
            '@typescript-eslint/no-require-imports': 'off',
            // 允许非空断言（如 req.user!.id）
            '@typescript-eslint/no-non-null-assertion': 'off',
        },
    },

    // 关闭与 Prettier 冲突的规则
    eslintConfigPrettier,
);
