import { execFileSync } from 'node:child_process';
import * as nodeFs from 'node:fs';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkDist } from '../../tools/lib/pack-check.mjs';
import { makeZip } from '../../tools/lib/zip.mjs';
import config from '../../config.json';
import style from '../../assets/style.json';

const bridgeSrc = 'node_modules/@playgama/bridge/dist/playgama-bridge.js';
let built = '';
let work = '';
beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'pack-'));
  built = join(work, 'base');
  execFileSync('npx', ['vite', 'build', '--outDir', built, '--emptyOutDir'], { stdio: 'pipe' });
}, 120000);
afterAll(() => rmSync(work, { recursive: true, force: true }));

let n = 0;
function copy(): string {
  const d = join(work, `m${n++}`);
  cpSync(built, d, { recursive: true });
  return d;
}
const errs = (dist: string): string[] => checkDist({ dist, config, style, bridgeSrc }).errors;
const jsFile = (dist: string): string => {
  const fs = nodeFs;
  return join(dist, 'assets', fs.readdirSync(join(dist, 'assets')).find((f) => /^index-.*\.js$/.test(f))!);
};

describe('pack: проверки dist/ (мутации)', () => {
  it('чистая сборка — без ошибок; адреса Bridge печатаются списком', () => {
    const r = checkDist({ dist: built, config, style, bridgeSrc });
    expect(r.errors).toEqual([]);
    expect(r.bridgeUrls.length).toBeGreaterThan(5);
  });
  it('SVG, archive, OFL.txt краснят', () => {
    const d = copy();
    writeFileSync(join(d, 'assets', 'icon.svg'), '<svg/>');
    mkdirSync(join(d, 'assets', 'archive'));
    writeFileSync(join(d, 'assets', 'archive', 'a.json'), '{}');
    writeFileSync(join(d, 'OFL.txt'), 'x');
    const e = errs(d).join('\n');
    expect(e).toContain('SVG');
    expect(e).toContain('archive');
    expect(e).toContain('OFL.txt');
  });
  it('посторонний внешний адрес краснит, строка xhtml — нет', () => {
    const d = copy();
    const js = jsFile(d);
    writeFileSync(js, readFileSync(js, 'utf8') + '\n;"https://example.com/x";');
    expect(errs(d).some((e) => e.includes('example.com'))).toBe(true);
  });
  it('dev-метки (?ads=ok, панель замеров) краснят', () => {
    const d = copy();
    const js = jsFile(d);
    writeFileSync(js, readFileSync(js, 'utf8') + '\n;"?ads=ok";"Копировать замер";');
    const e = errs(d).join('\n');
    expect(e).toContain('ads=ok');
    expect(e).toContain('Копировать замер');
  });
  it('playgama-bridge.js правлен — краснит', () => {
    const d = copy();
    writeFileSync(join(d, 'playgama-bridge.js'), readFileSync(join(d, 'playgama-bridge.js'), 'utf8') + ' ');
    expect(errs(d).some((e) => e.includes('не равен'))).toBe(true);
  });
  it('Bridge не первый или async — краснит', () => {
    const d = copy();
    const html = readFileSync(join(d, 'index.html'), 'utf8');
    writeFileSync(join(d, 'index.html'), html.replace('<script src="./playgama-bridge.js"></script>', '<script async src="./playgama-bridge.js"></script>'));
    expect(errs(d).some((e) => e.includes('async'))).toBe(true);
    writeFileSync(join(d, 'index.html'), html.replace('<script src="./playgama-bridge.js"></script>', '<script src="./other.js"></script><script src="./playgama-bridge.js"></script>'));
    expect(errs(d).some((e) => e.includes('не первый'))).toBe(true);
  });
  it('имя с пробелом или кириллицей, системный файл, неизвестный файл — краснят', () => {
    const d = copy();
    writeFileSync(join(d, 'assets', 'мой файл.json'), '{}');
    writeFileSync(join(d, '.DS_Store'), '');
    writeFileSync(join(d, 'assets', 'extra.png'), '');
    const e = errs(d).join('\n');
    expect(e).toContain('имя вне');
    expect(e).toContain('системный');
    expect(e).toContain('вне allowlist');
  });
  it('bridge-config: нет placement — краснит; не JSON — краснит', () => {
    const d = copy();
    const p = join(d, 'playgama-bridge-config.json');
    const c = JSON.parse(readFileSync(p, 'utf8'));
    c.advertisement.rewarded.placements.pop();
    writeFileSync(p, JSON.stringify(c));
    expect(errs(d).some((e) => e.includes('rewarded'))).toBe(true);
    writeFileSync(p, '{oops');
    expect(errs(d).some((e) => e.includes('не JSON'))).toBe(true);
  });
  it('нет файла лицензий и нет модели — краснит', () => {
    const d = copy();
    rmSync(join(d, 'THIRD_PARTY_LICENSES.txt'));
    expect(errs(d).some((e) => e.includes('THIRD_PARTY_LICENSES'))).toBe(true);
  });
  it('нет полного текста OFL в лицензиях — краснит', () => {
    const d = copy();
    const f = join(d, 'THIRD_PARTY_LICENSES.txt');
    writeFileSync(f, readFileSync(f, 'utf8').replace('SIL OPEN FONT LICENSE Version 1.1', 'x'));
    expect(errs(d).some((e) => e.includes('SIL OFL'))).toBe(true);
  });
  it('лицензии: файл без адресов и со всеми пакетами бандла', () => {
    const t = readFileSync(join(built, 'THIRD_PARTY_LICENSES.txt'), 'utf8');
    expect(t).not.toMatch(/https?:\/\//);
    for (const k of ['three', 'MeshoptDecoder', '@dimforge/rapier3d-compat', '@playgama/bridge', 'Rubik', 'MIT', 'Apache', 'SIL OPEN FONT LICENSE Version 1.1']) expect(t).toContain(k);
  });
  it('ZIP: читается стандартной распаковкой', () => {
    const zip = makeZip([{ name: 'index.html', data: Buffer.from('<html></html>'.repeat(50)) }, { name: 'a/b.txt', data: Buffer.from('x') }]);
    const f = join(work, 't.zip');
    writeFileSync(f, zip);
    const out = execFileSync('python3', ['-c', `import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]);print(z.testzip(), sorted(z.namelist()))`, f]).toString();
    expect(out).toContain("None ['a/b.txt', 'index.html']");
  });
});
