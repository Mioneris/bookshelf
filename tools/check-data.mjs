// npm run check:data — проверка данных: config.json по схеме, согласование со style.json, locales, звук, модели.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAudio } from './lib/audio-check.mjs';
import { checkConfig, checkGoalBannerSize, checkLandscape, checkLightKeys, checkShared, checkStepKeys, checkStyleNumbers } from './lib/config-check.mjs';
import { checkLocales } from './lib/locales-check.mjs';
import { checkModels, parseGlbJson } from './lib/models-check.mjs';

const root = resolve(process.env.CHECK_DATA_ROOT ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));

function walk(dir, base = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, base, out);
    else out.push(p);
  }
  return out;
}

export function loadAll() {
  const config = readJson('config.json');
  const style = readJson('assets/style.json');
  const files = style.render3d.models.files.map((f) => ({
    name: f.file,
    glb: parseGlbJson(readFileSync(join(root, 'assets', f.file))),
    catalog: readJson(`assets/${f.catalog}`),
  }));
  const audioDir = join(root, 'assets/audio');
  const audioFiles = new Map(walk(audioDir).map((p) => [p.slice(audioDir.length + 1).split('\\').join('/'), statSync(p).size]));
  const codeSources = walk(join(root, 'src')).filter((p) => p.endsWith('.ts')).map((p) => readFileSync(p, 'utf8'));
  return {
    config,
    style,
    files,
    audioFiles,
    codeSources,
    en: readJson('locales/en.json'),
    ru: readJson('locales/ru.json'),
    licenses: readFileSync(join(root, 'LICENSES.md'), 'utf8'),
  };
}

export function runAll(d) {
  return [
    ...checkConfig(d.config, d.style),
    ...checkShared(d.config, d.style),
    ...checkLightKeys(d.style),
    ...checkLandscape(d.style),
    ...checkStyleNumbers(d.style),
    ...checkStepKeys(d.style),
    ...checkGoalBannerSize(d.style, d.files),
    ...checkLocales({ en: d.en, ru: d.ru, style: d.style, codeSources: d.codeSources }),
    ...checkAudio({ config: d.config, files: d.audioFiles, licenses: d.licenses }),
    ...checkModels({ config: d.config, style: d.style, files: d.files, fileExists: (rel) => existsSync(join(root, rel)) }),
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const d = loadAll();
  const errors = runAll(d);
  if (errors.length) {
    console.error(`check:data — ошибок: ${errors.length}`);
    for (const e of errors) console.error(' ✗ ' + e);
    process.exit(1);
  }
  const total = d.files.reduce((s, f) => s + Object.keys(f.catalog.models).length, 0);
  console.log(`check:data — config.json по схеме (${d.config.levels.length} уровней), общие ключи со style.json, locales (${Object.keys(d.en).length} ключей), звук (${d.audioFiles.size} файлов), модели (${d.files.length} файла, ${total} имён) — ок`);
}
