import { defineConfig } from 'vite';

// Панель замеров и dev-набор живут только в dev-сервере и в сборке `--mode measure`.
// __MEASURE__ подставляется статически: в обычном dist/ ветки вырезаются целиком.
export default defineConfig(({ command, mode }) => ({
  base: './',
  define: {
    __MEASURE__: JSON.stringify(command === 'serve' || mode === 'measure'),
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
  server: { host: true },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
}));
