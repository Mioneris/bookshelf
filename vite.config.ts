import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { playgamaBridge } from '@playgama/bridge/vite';
import { thirdPartyLicenses } from './tools/vite-licenses.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// Панель замеров и dev-набор живут только в dev-сервере и в сборке `--mode measure`.
// __MEASURE__ подставляется статически: в обычном dist/ ветки вырезаются целиком.
export default defineConfig(({ command, mode }) => ({
  base: './',
  // playgama-bridge.js — первым скриптом в <head>, файл из node_modules без правок (PLATFORM §2.2)
  plugins: [playgamaBridge({ mode: 'local' }), thirdPartyLicenses()],
  define: {
    __MEASURE__: JSON.stringify(command === 'serve' || mode === 'measure'),
    __APP_VERSION__: JSON.stringify(pkg.version),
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
