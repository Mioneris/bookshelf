import tseslint from 'typescript-eslint';

const FORBID_ENGINE = {
  patterns: [
    { group: ['three', 'three/*', '@dimforge/*'], message: 'Домен и раскладка не знают про движок (architecture.md, «Слои»).' },
  ],
};
const FORBID_DOM = ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'requestAnimationFrame'].map((name) => ({
  name,
  message: 'Домен и раскладка — чистые функции, без DOM.',
}));

export default tseslint.config(
  { ignores: ['dist', 'dist-measure', 'node_modules', 'prototype', 'assets', 'docs', 'tools/hooks'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/domain/**/*.ts', 'src/layout/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', FORBID_ENGINE],
      'no-restricted-globals': ['error', ...FORBID_DOM],
      'no-restricted-properties': ['error', { object: 'globalThis', property: 'window', message: 'Без DOM.' }],
    },
  },
  {
    files: ['tools/**/*.d.mts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    files: ['tools/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly' } },
  },
);
