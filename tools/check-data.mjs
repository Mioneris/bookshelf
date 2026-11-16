// npm run check:data — проверка данных. Ф2а: модели. Остальное (схема config.json, locales, звук) — Ф2б.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkModels, parseGlbJson } from './lib/models-check.mjs';

const root = resolve(process.env.CHECK_DATA_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));

const config = readJson('config.json');
const style = readJson('assets/style.json');
const files = style.render3d.models.files.map((f) => ({
  name: f.file,
  glb: parseGlbJson(readFileSync(join(root, 'assets', f.file))),
  catalog: readJson(`assets/${f.catalog}`),
}));

const errors = checkModels({ config, style, files, fileExists: (rel) => existsSync(join(root, rel)) });
if (errors.length) {
  console.error(`check:data — ошибок: ${errors.length}`);
  for (const e of errors) console.error(' ✗ ' + e);
  process.exit(1);
}
const total = files.reduce((s, f) => s + Object.keys(f.catalog.models).length, 0);
console.log(`check:data — модели: ${files.length} файла, ${total} имён, расширения, бюджеты, размеры мелочей, стены тем — ок`);
