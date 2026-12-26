import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['src/sw.template.js', 'dist', 'node_modules', 'test-results', 'playwright-report', 'shots'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/consistent-type-imports': 'error',
      eqeqeq: 'error',
      'prefer-const': 'error',
    },
  },
  {
    files: ['scripts/**/*.js', 'tools/**/*.js'],
    languageOptions: { globals: { console: 'readonly', process: 'readonly', URL: 'readonly', Buffer: 'readonly' } },
  },
  {
    // Half of this one runs in a page.
    files: ['tools/sound/record.js'],
    languageOptions: { globals: Object.fromEntries(['window', 'location', 'localStorage', 'OfflineAudioContext', 'setTimeout', 'performance', 'btoa'].map((k) => [k, 'readonly'])) },
  },
);
