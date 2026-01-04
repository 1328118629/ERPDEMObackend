const js = require('@eslint/js');
const tsParser = require('@typescript-eslint/parser');
const tsPlugin = require('@typescript-eslint/eslint-plugin');
const reactHooks = require('eslint-plugin-react-hooks');
const reactRefresh = require('eslint-plugin-react-refresh');
const prettier = require('eslint-config-prettier');

/** @type {import('eslint').Linter.FlatConfig[]} */
module.exports = [
    { ignores: ['dist/**', 'node_modules/**'] },

    js.configs.recommended,

    {
        files: ['**/*.ts', '**/*.tsx'],
        languageOptions: {
            parser: tsParser,
            parserOptions: {
                ecmaVersion: 'latest',
                sourceType: 'module',
                ecmaFeatures: { jsx: true },
            },
        },
        plugins: {
            '@typescript-eslint': tsPlugin,
            'react-hooks': reactHooks,
            'react-refresh': reactRefresh,
        },
        rules: {
            ...tsPlugin.configs.recommended.rules,
            ...reactHooks.configs.recommended.rules,
            ...(prettier.rules || {}),

            // Keep noise low for the current codebase; tighten gradually.
            'no-undef': 'off',
            'no-case-declarations': 'off',
            'no-useless-escape': 'off',
            'no-constant-binary-expression': 'off',
            'no-extra-boolean-cast': 'off',
            '@typescript-eslint/no-unused-expressions': 'off',

            '@typescript-eslint/no-explicit-any': 'off',
            '@typescript-eslint/ban-ts-comment': 'off',
            '@typescript-eslint/no-unused-vars': 'off',
            'no-unused-vars': 'off',

            // React 19 + Vite fast refresh safety.
            'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
        },
    },
];


