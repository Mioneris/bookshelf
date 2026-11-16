// npm run pack — сборка, проверки dist/ и ZIP `<игра>-<версия>-<хэш>.zip` в release/ (PLATFORM §8.1).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDist, listFiles } from './lib/pack-check.mjs';
import { makeZip } from './lib/zip.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (rel) => JSON.parse(readFileSync(join(root, rel), 'utf8'));
const config = readJson('config.json');
const style = readJson('assets/style.json');
const pkg = readJson('package.json');

if (!process.argv.includes('--no-build')) {
  execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
}

const dist = join(root, 'dist');
const bridgeSrc = join(root, 'node_modules/@playgama/bridge/dist/playgama-bridge.js');
const r = checkDist({ dist, config, style, bridgeSrc });

const files = listFiles(dist);
const entries = files.map((name) => ({ name, data: readFileSync(join(dist, name)) }));
const hash = createHash('sha256');
for (const e of entries) hash.update(e.name).update(e.data);
const short = hash.digest('hex').slice(0, 8);
const zip = makeZip(entries);
const limit = config.release.maxArchiveBytes;
if (zip.length > limit) r.errors.push(`архив ${zip.length} Б > release.maxArchiveBytes ${limit} Б`);

console.log(`pack — Bridge ${pkg.dependencies['@playgama/bridge']}: адреса внутри playgama-bridge.js (${r.bridgeUrls.length}, проверка их пропускает):`);
for (const u of r.bridgeUrls) console.log('   ' + u);

if (r.errors.length) {
  console.error(`pack — ошибок: ${r.errors.length}`);
  for (const e of r.errors) console.error(' ✗ ' + e);
  process.exit(1);
}
const out = join(root, 'release');
mkdirSync(out, { recursive: true });
const name = `shelf-shake-${pkg.version}-${short}.zip`;
writeFileSync(join(out, name), zip);
console.log(`pack — ок: ${files.length} файлов, dist ${r.bytes} Б, архив ${zip.length} Б (лимит ${limit} Б) → release/${name}`);
