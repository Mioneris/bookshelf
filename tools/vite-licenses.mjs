// Vite-плагин: THIRD_PARTY_LICENSES.txt в корень dist/ (решение Ильяса 16.11.2026, вариант A).
// Минификатор вырезает комментарии лицензий; MIT и Apache-2.0 требуют сохранять уведомление и текст.
// Тексты берутся из node_modules без правок, кроме одного: адреса записаны без схемы (http:// и https://),
// потому что в архиве внешних адресов нет (правило pack).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p) => readFileSync(p, 'utf8');
// запуск из корня репозитория (npm run build)
const pkgRoot = (name) => join(process.cwd(), 'node_modules', name) + '/';
const noScheme = (s) => s.replace(/https?:\/\//g, '');

export const LICENSE_FILE = 'THIRD_PARTY_LICENSES.txt';

export function buildLicenseText() {
  const sections = [];
  const add = (title, version, license, text) => sections.push(`==== ${title} ${version} — ${license} ====\n\n${noScheme(text).trim()}\n`);
  const ver = (name) => JSON.parse(read(`${pkgRoot(name)}package.json`)).version;

  add('three', ver('three'), 'MIT', read(`${pkgRoot('three')}LICENSE`));
  const meshopt = read(`${pkgRoot('three')}examples/jsm/libs/meshopt_decoder.module.js`).split('\n').slice(0, 2).join('\n');
  add('meshoptimizer (MeshoptDecoder, в составе three)', '', 'MIT', meshopt);
  add('@dimforge/rapier3d-compat', ver('@dimforge/rapier3d-compat'), 'Apache-2.0', read(`${pkgRoot('@dimforge/rapier3d-compat')}LICENSE`));
  add('@playgama/bridge (файл playgama-bridge.js, без правок)', ver('@playgama/bridge'), 'LGPL-3.0-or-later', read(`${pkgRoot('@playgama/bridge')}LICENSE`));
  // полный текст SIL OFL 1.1 из assets/fonts/OFL.txt (файл только читаем; отдельным файлом в архив не идёт)
  add('Rubik (шрифт)', '', 'SIL Open Font License 1.1', read(join(process.cwd(), 'assets/fonts/OFL.txt')));
  return `Shelf Shake — лицензии сторонних компонентов\n\n${sections.join('\n')}`;
}

export function thirdPartyLicenses() {
  return {
    name: 'third-party-licenses',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: LICENSE_FILE, source: buildLicenseText() });
    },
  };
}
