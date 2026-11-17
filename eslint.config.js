import tseslint from 'typescript-eslint';

// Границы слоёв (architecture.md «Слои», PLATFORM §2.1). Мутации проверяет tests/lint/boundaries.test.ts.
const ENGINE = ['three', 'three/*', '@dimforge/*'];
const BRIDGE = ['@playgama/*', '**/playgama-bridge*', '**/services/playgama/*', '**/services/playgama'];
const msg = (m) => ({ message: m });

const noEngine = { group: ENGINE, ...msg('Движок (three, Rapier) живёт только в src/scene, src/physics, src/dev.') };
const noBridge = { group: BRIDGE, ...msg('Bridge подключается только в src/services/playgama/; остальной код видит порты (src/platform).') };

const FORBID_DOM = ['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'indexedDB', 'requestAnimationFrame'].map((name) => ({
  name,
  message: 'Домен, раскладка и порты — без DOM.',
}));
// Web Storage, IndexedDB и cookies запрещены во всём src/ (PLATFORM §4)
const STORAGE_GLOBALS = ['localStorage', 'sessionStorage', 'indexedDB'].map((name) => ({ name, message: 'Сейв — только StoragePort (bridge.storage).' }));
const STORAGE_SYNTAX = [
  { selector: "MemberExpression[object.name='document'][property.name='cookie']", message: 'Cookies запрещены.' },
  { selector: "MemberExpression[property.name=/^(localStorage|sessionStorage|indexedDB)$/]", message: 'Web Storage и IndexedDB запрещены.' },
  { selector: "CallExpression[callee.property.name='addEventListener'][arguments.0.value='visibilitychange']", message: 'visibilitychange напрямую не слушать: «скрыта» приходит через PlatformPort (PLATFORM §13).' },
];

export default tseslint.config(
  { ignores: ['dist', 'dist-measure', 'node_modules', 'prototype', 'assets', 'docs', 'tools/hooks'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', ...STORAGE_GLOBALS],
      'no-restricted-syntax': ['error', ...STORAGE_SYNTAX],
    },
  },
  // чистые слои: без движка, Bridge и DOM
  {
    files: ['src/domain/**/*.ts', 'src/layout/**/*.ts', 'src/platform/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [noEngine, noBridge] }],
      'no-restricted-globals': ['error', ...FORBID_DOM],
      'no-restricted-properties': ['error', { object: 'globalThis', property: 'window', message: 'Без DOM.' }],
      'no-restricted-syntax': ['error', ...STORAGE_SYNTAX],
    },
  },
  // движок — только сцена, физика, dev; Bridge вне своего слоя запрещён везде
  {
    // src/app — корень сборки: единственное место, где services/playgama подключается к портам
    files: ['src/app/**/*.ts', 'src/data/**/*.ts', 'src/i18n/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: BRIDGE.filter((g) => !g.includes('services/playgama')), ...msg('Bridge — только в src/services/playgama/.') }] }],
    },
  },
  {
    files: ['src/scene/**/*.ts', 'src/physics/**/*.ts', 'src/dev/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [noBridge] }],
    },
  },
  // звук: ни движка рендера и физики, ни Bridge; DOM (Web Audio, <audio>) — здесь можно
  {
    files: ['src/audio/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [noEngine, noBridge] }],
    },
  },
  {
    files: ['src/services/playgama/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [noEngine] }],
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
