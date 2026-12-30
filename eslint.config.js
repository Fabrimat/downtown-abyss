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
    // Whatever decides where something stands must come out the same in every browser, see src/core/exact.ts.
    files: ['src/core/exact.ts', 'src/core/rng.ts', 'src/sim/plan/**/*.ts', 'src/sim/seasonal.ts', 'src/sim/cradle.ts', 'src/sim/terrain.ts', 'src/sim/rounds.ts', 'src/sim/food.ts'],
    rules: {
      'no-restricted-properties': ['error', ...['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'hypot', 'cbrt', 'pow', 'exp', 'expm1', 'log', 'log2', 'log10', 'log1p'].map((property) => ({ object: 'Math', property, message: 'Browsers do not agree about its last digit. Take the one in src/core/exact.ts.' }))],
      'no-restricted-syntax': ['error', { selector: "BinaryExpression[operator='**']", message: 'Browsers do not agree about the last digit of a power. Multiply instead.' }],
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
