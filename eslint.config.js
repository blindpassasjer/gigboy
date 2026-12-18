import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores([
    'dist',
    'dist-*',
    'data',
    'android',
    'graphify-out',
    'public',
    '.pgdata',
    '.attachments',
  ]),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
    ],
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // The classic hook rules. react-hooks 7's `recommended` also enables the
      // React Compiler rules (set-state-in-effect, refs, purity, ...), which the
      // codebase doesn't satisfy yet — opt into those separately.
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    // Design preview entry points render their page from the same file; no fast refresh needed.
    files: ['previews/*/main.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
])
