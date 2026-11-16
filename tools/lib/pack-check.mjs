// Проверки dist/ перед архивом (PLATFORM §8.1). Чистая функция над каталогом.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const XHTML = 'http://www.w3.org/1999/xhtml';
const TEXT_EXT = /\.(js|mjs|html|css|json|txt|map)$/i;
const SYSTEM = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|__MACOSX|\..*)$/;
const NAME_OK = /^[A-Za-z0-9._-]+$/;
// разработческие метки: в обычный dist/ не попадают
export const DEV_MARKERS = ['Копировать замер', 'Измерить', 'ads=ok', 'fps=1', 'bridge=0', 'mute=1', '__game', '__MEASURE__', 'devMain'];
const MAX_FILES = 8000;

export function listFiles(dir, base = dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) listFiles(p, base, out);
    else out.push(p.slice(base.length + 1).split('\\').join('/'));
  }
  return out.sort();
}

/** имя без хэша Vite: `shelf-3ehUuhNE.glb` → `shelf.glb` */
const unhash = (name) => name.replace(/-[A-Za-z0-9_-]{8}(\.[a-z0-9]+)$/i, '$1');

/** Допустимые имена файлов в assets/ по данным (allowlist). */
export function allowedAssets(config, style) {
  const set = new Set();
  const base = (p) => p.split('/').pop();
  for (const f of style.render3d.models.files) {
    set.add(base(f.file));
    set.add(base(f.catalog));
  }
  for (const th of Object.values(style.themes)) if (th && typeof th === 'object' && th.wall_file) set.add(base(th.wall_file));
  set.add('rubik-latin-wght-normal.woff2');
  set.add('rubik-cyrillic-wght-normal.woff2');
  for (const f of config.audio.formats) {
    set.add(`${config.audio.music}.${f}`);
    for (const s of config.audio.sfx) set.add(`${s}.${f}`);
  }
  return set;
}

/**
 * @param {{dist:string, config:any, style:any, bridgeSrc:string}} d bridgeSrc — файл из node_modules
 * @returns {{errors:string[], bridgeUrls:string[], files:string[], bytes:number}}
 */
export function checkDist(d) {
  const errors = [];
  const err = (m) => errors.push(m);
  const files = listFiles(d.dist);
  let bytes = 0;
  for (const f of files) bytes += statSync(join(d.dist, f)).size;

  if (!files.includes('index.html')) err('index.html не в корне dist/');
  if (files.length > MAX_FILES) err(`файлов ${files.length} > ${MAX_FILES}`);
  for (const f of files) {
    for (const seg of f.split('/')) if (!NAME_OK.test(seg)) err(`имя вне [A-Za-z0-9._-]: ${f}`);
    if (SYSTEM.test(f)) err(`системный файл: ${f}`);
    if (/(^|\/)archive\//.test(f)) err(`assets/archive в архиве: ${f}`);
    if (/\.svg$/i.test(f)) err(`SVG в архиве: ${f}`);
    if (/(^|\/)OFL\.txt$/i.test(f)) err(`OFL.txt в архиве: ${f}`);
  }

  // allowlist assets/
  const allowed = allowedAssets(d.config, d.style);
  const rootAllowed = new Set(['index.html', 'playgama-bridge.js', 'playgama-bridge-config.json', 'THIRD_PARTY_LICENSES.txt']);
  for (const f of files) {
    if (rootAllowed.has(f)) continue;
    if (!f.startsWith('assets/')) {
      err(`файл вне allowlist: ${f}`);
      continue;
    }
    const n = unhash(f.slice('assets/'.length));
    if (/^index\.(js|css)$/.test(n)) continue;
    if (!allowed.has(n)) err(`файл вне allowlist: ${f}`);
  }
  if (files.includes('THIRD_PARTY_LICENSES.txt') && !readFileSync(join(d.dist, 'THIRD_PARTY_LICENSES.txt'), 'utf8').includes('SIL OPEN FONT LICENSE Version 1.1')) err('в THIRD_PARTY_LICENSES.txt нет полного текста SIL OFL 1.1 (шрифт Rubik)');
  for (const req of ['playgama-bridge.js', 'playgama-bridge-config.json', 'THIRD_PARTY_LICENSES.txt']) if (!files.includes(req)) err(`нет ${req}`);
  for (const f of d.style.render3d.models.files) {
    for (const p of [f.file, f.catalog]) if (!files.some((x) => x.startsWith('assets/') && unhash(x.slice(7)) === p.split('/').pop())) err(`нет в dist/: ${p}`);
  }

  // index.html: Bridge первым скриптом в <head>, не async
  const html = files.includes('index.html') ? readFileSync(join(d.dist, 'index.html'), 'utf8') : '';
  const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? '';
  const firstScript = head.match(/<script\b[^>]*>/i)?.[0] ?? '';
  if (!/src\s*=\s*["']\.?\/?playgama-bridge\.js["']/.test(firstScript)) err('playgama-bridge.js не первый скрипт в <head>');
  if (/\b(async|defer|type\s*=\s*["']module["'])\b/i.test(firstScript)) err('playgama-bridge.js подключён с async/defer/module');

  // файл Bridge побайтно равен файлу из node_modules
  let bridgeUrls = [];
  if (files.includes('playgama-bridge.js')) {
    const a = readFileSync(join(d.dist, 'playgama-bridge.js'));
    const b = readFileSync(d.bridgeSrc);
    if (!a.equals(b)) err('playgama-bridge.js не равен файлу из node_modules');
    bridgeUrls = [...new Set(a.toString('utf8').match(/https?:\/\/[^\s"'`)<>\\]+/g) ?? [])].sort();
  }

  // bridge-config
  if (files.includes('playgama-bridge-config.json')) {
    try {
      const c = JSON.parse(readFileSync(join(d.dist, 'playgama-bridge-config.json'), 'utf8'));
      const ids = (k) => (c.advertisement?.[k]?.placements ?? []).map((p) => p.id).sort();
      if (JSON.stringify(ids('rewarded')) !== JSON.stringify(['double_chance', 'hint', 'reshake'])) err('bridge-config: placements rewarded ≠ hint, reshake, double_chance');
      if (JSON.stringify(ids('interstitial')) !== JSON.stringify(['ad_pause_menu', 'ad_result'])) err('bridge-config: placements interstitial ≠ ad_result, ad_pause_menu');
    } catch (e) {
      err(`bridge-config не JSON: ${e.message}`);
    }
  }

  // внешние адреса и dev-метки в тексте (кроме самого Bridge)
  for (const f of files) {
    if (!TEXT_EXT.test(f)) continue;
    const text = readFileSync(join(d.dist, f), 'utf8');
    if (f !== 'playgama-bridge.js') {
      for (const u of new Set(text.match(/https?:\/\/[^\s"'`)<>\\]+/g) ?? [])) if (u !== XHTML) err(`внешний адрес в ${f}: ${u}`);
      for (const m of DEV_MARKERS) if (text.includes(m)) err(`dev-метка «${m}» в ${f}`);
    }
  }

  // лимит размера проверяет pack по готовому zip
  return { errors, bridgeUrls, files, bytes };
}
