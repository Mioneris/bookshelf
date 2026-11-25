// e2e стенда (Ф3в): поворот окна посреди жеста и посреди переезда ящика. Playwright, сборка measure (dev-крючки __game/__play/__shell), детерминированный режим.
// npm run e2e [-- --no-build] [--dist <папка>] [--only gesture,slide]
// Проверяет: книга не теряется (вернулась в лоток), ввод не зависает (следующая книга берётся), куча цела (число тел и порядок сверху).
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const dist = resolve(val('--dist', join(root, 'dist-measure')));
const only = val('--only', null)?.split(',') ?? null;
const PORTRAIT = [412, 915];
const LANDSCAPE = [915, 412];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain', '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };

if (!flag('--no-build') && !flag('--dist')) execSync('npx vite build --mode measure --outDir dist-measure', { cwd: root, stdio: 'ignore' });
if (!existsSync(join(dist, 'index.html'))) throw new Error('нет dist-measure/ — запусти без --no-build');

const srv = createServer((req, rsp) => {
  const url = new URL(req.url ?? '/', 'http://x');
  let p = normalize(join(dist, decodeURIComponent(url.pathname)));
  if (!p.startsWith(dist)) return void rsp.writeHead(403).end();
  if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
  if (!existsSync(p)) return void rsp.writeHead(404).end();
  rsp.writeHead(200, { 'Content-Type': MIME[extname(p)] ?? 'application/octet-stream' });
  createReadStream(p).pipe(rsp);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const results = [];
const fails = [];
function check(name, ok, info = '') {
  results.push({ name, ok });
  console.log(`  ${ok ? '✓' : '✗'} ${name}${info ? ' — ' + info : ''}`);
  if (!ok) fails.push(name);
}

/** Страница уровня в det-режиме: кадры гонит detAdvance; окно меняется setViewportSize. */
async function open([w, h], level = 4) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${origin}/index.html?fresh=1&level=${level}&det=1`);
  await page.waitForFunction(() => window.__shell?.ready === true, null, { timeout: 90000 });
  await adv(page, 1200);
  return { ctx, page, errors };
}
const adv = (page, ms) => page.evaluate((m) => window.__game.detAdvance(m), ms);
/** Менять окно: ResizeObserver срабатывает асинхронно, потом кадры подхватывают раскладку. */
async function resize(page, [w, h]) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForFunction(([W, H]) => window.__game.layout.window[0] === W && window.__game.layout.window[1] === H, [w, h], { timeout: 10000 }).catch(() => {});
  await adv(page, 100);
}
/** Встряхнуть и дойти до sorting. Возвращает мс, потраченные до ввода. */
async function shakeToSorting(page) {
  await page.evaluate(() => window.__play.shake());
  let t = 0;
  while (t < 20000) {
    await adv(page, 100);
    t += 100;
    if (await page.evaluate(() => window.__play.match.phase === 'sorting' && !window.__game.inputLocked)) return t;
  }
  throw new Error('ввод не открылся за 20 с');
}
const state = (page) =>
  page.evaluate(() => {
    const m = window.__play.match, g = window.__game;
    const bodies = [...g.tray.bodies.entries()].map(([id, e]) => [id, e.body.translation().y]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    return {
      phase: m.phase, hand: m.hand, tray: m.trayIds.length, bodies: bodies.length, top: bodies.slice(0, 8).map((b) => b[0]),
      pointer: window.__play.pointer !== null, locked: g.inputLocked, orient: g.layout.orientation, moving: g.flow.moving, slideT: g.flow.t, win: g.layout.window,
    };
  });
/** css-точка над телом лотка (перебор сетки по зоне лотка через pickBody). */
function findBody(page) {
  return page.evaluate(() => {
    const g = window.__game, m = window.__play.match, l = g.layout;
    const [zx, zy, zw, zh] = l.zones.tray;
    for (let j = 0.15; j <= 0.9; j += 0.05) for (let i = 0.1; i <= 0.9; i += 0.05) {
      const x = (zx + zw * i) * l.k, y = (zy + zh * j) * l.k;
      const id = g.pickBody(x, y);
      if (id !== null && m.trayIds.includes(id)) return { id, x, y };
    }
    return null;
  });
}
/** Взять книгу из лотка и потянуть. Возвращает { id, x, y } или null. */
async function grab(page) {
  const b = await findBody(page);
  if (!b) return null;
  await page.mouse.move(b.x, b.y);
  await page.mouse.down();
  await page.mouse.move(b.x + 6, b.y - 30, { steps: 3 });
  await adv(page, 50);
  return b;
}
/** Следующая книга берётся и отпускается в лоток — ввод жив. */
async function nextBookWorks(page, label) {
  const before = await state(page);
  const b = await grab(page);
  const s = await state(page);
  const ok = !!b && s.hand === b.id && s.pointer;
  if (b) {
    await page.mouse.move(b.x, b.y, { steps: 2 }); // над лотком: drop(null) вернёт в лоток
    await page.mouse.up();
  }
  await adv(page, 100);
  const e = await state(page);
  check(`${label}: следующая книга берётся и отпускается`, ok && e.hand === null && !e.pointer && e.tray === before.tray, `рука ${s.hand}, лоток ${before.tray}→${e.tray}`);
}

const want = (n) => !only || only.includes(n);

// ---- 1. поворот посреди перетаскивания ----
async function gesture(from, to, label) {
  console.log(`\n— поворот посреди жеста: ${label}`);
  const { ctx, page, errors } = await open(from);
  try {
    await shakeToSorting(page);
    const s0 = await state(page);
    const b = await grab(page);
    const s1 = await state(page);
    check(`${label}: книга в руке до поворота`, !!b && s1.hand === b.id && s1.pointer, b ? `id ${b.id}` : 'тело не найдено');
    await resize(page, to);
    await adv(page, 300);
    const s2 = await state(page);
    check(`${label}: после поворота рука пуста, жест снят`, s2.hand === null && !s2.pointer && s2.orient !== s0.orient, `ориентация ${s0.orient}→${s2.orient}`);
    check(`${label}: книга вернулась в лоток`, s2.tray === s0.tray && b && (await page.evaluate((id) => window.__play.match.trayIds.includes(id), b.id)), `в лотке ${s0.tray}→${s2.tray}`);
    await page.mouse.up(); // запоздалый up от пальца не ломает
    await adv(page, 100);
    check(`${label}: запоздалый отпуск ничего не ломает`, (await state(page)).hand === null);
    await adv(page, 2500); // в ландшафт — пусть ящик доедет
    check(`${label}: ввод открыт`, !(await state(page)).locked);
    await nextBookWorks(page, label);
    check(`${label}: тел в лотке прежнее число`, (await state(page)).bodies === s0.bodies, `${s0.bodies}→${(await state(page)).bodies}`);
  } catch (e) {
    check(`${label}: сценарий дошёл до конца`, false, e.message);
  }
  check(`${label}: ноль ошибок страницы`, (await Promise.resolve(errors)).length === 0, errors.slice(0, 2).join(' | '));
  await ctx.close();
}

// ---- 2. поворот посреди переезда ящика ----
// Контроль: тот же сценарий без поворота даёт «что сверху»; с поворотом на fall_ms + t куча та же (физика от раскладки не зависит).
async function slide() {
  console.log('\n— поворот посреди переезда ящика (ландшафт → портрет)');
  // fall_ms берём из config.json: окно переезда — [fall_ms, fall_ms + forward_ms]
  const cfg = JSON.parse((await import('node:fs')).readFileSync(join(root, 'config.json'), 'utf8'));
  const style = JSON.parse((await import('node:fs')).readFileSync(join(root, 'assets/style.json'), 'utf8'));
  const fall = cfg.shake.fall_ms;
  const fwd = style.geometry.layouts.landscape.slide.forward_ms;
  console.log(`  fall_ms ${fall}, forward_ms ${fwd}`);
  const points = [Math.round(fwd * 0.2), Math.round(fwd * 0.5), Math.round(fwd * 0.85)];
  const control = await slideRunWith(fall, null, 0);
  check('контроль без поворота: куча собрана', !control.error && control.end.bodies > 0 && control.end.phase === 'sorting', control.error ?? `тел ${control.end?.bodies}`);
  for (const p of points) {
    const label = `fall_ms+${p}`;
    const r = await slideRunWith(fall, LANDSCAPE.slice().reverse(), p);
    check(`${label}: сценарий дошёл до конца`, !r.error, r.error ?? '');
    if (r.error) continue;
    check(`${label}: на момент поворота ящик едет`, r.mid.moving && r.mid.slideT > 0 && r.mid.slideT < 1, `t ${r.mid.slideT?.toFixed(2)}`);
    check(`${label}: после поворота ориентация портрет, переезд снят`, r.afterRotate.orient === 'portrait' && !r.afterRotate.moving, `${r.afterRotate.orient}, едет ${r.afterRotate.moving}`);
    check(`${label}: ввод открылся (sorting, не заперт)`, r.end.phase === 'sorting' && !r.end.locked, `${r.end.phase}, заперт ${r.end.locked}`);
    check(`${label}: куча цела — число тел`, r.end.bodies === control.end.bodies, `${control.end.bodies}→${r.end.bodies}`);
    check(`${label}: куча цела — порядок сверху`, JSON.stringify(r.end.top) === JSON.stringify(control.end.top), `контроль ${control.end.top.slice(0, 4)}…, сейчас ${r.end.top.slice(0, 4)}…`);
    check(`${label}: следующая книга берётся`, r.nextOk === true);
    check(`${label}: ноль ошибок страницы`, r.errors.length === 0, r.errors.slice(0, 2).join(' | '));
  }
}

/** Встряска в ландшафте; на fall_ms + at мс часов лотка — поворот (если задан). */
async function slideRunWith(fall, rotateTo, at) {
  const { ctx, page, errors } = await open(LANDSCAPE);
  const out = { errors };
  try {
    await page.evaluate(() => window.__play.shake());
    let guard = 0;
    while (guard < 60000) {
      const s = await page.evaluate(() => ({ ph: window.__game.phase, rev: window.__game.flow.reversing, clock: window.__game.tray.clockMs }));
      if (s.ph === 'shaking' && !s.rev && s.clock >= fall + at) break;
      await adv(page, 20);
      guard += 20;
    }
    out.mid = await state(page);
    if (rotateTo) {
      await resize(page, rotateTo);
      out.afterRotate = await state(page);
    }
    let t = 0;
    while (t < 20000) {
      await adv(page, 100);
      t += 100;
      if (await page.evaluate(() => window.__play.match.phase === 'sorting' && !window.__game.inputLocked)) break;
    }
    await adv(page, 3000);
    out.end = await state(page);
    if (rotateTo) {
      const before = out.end;
      const b = await grab(page);
      const s = await state(page);
      let ok = !!b && s.hand === b.id;
      if (b) { await page.mouse.move(b.x, b.y, { steps: 2 }); await page.mouse.up(); }
      await adv(page, 100);
      const e = await state(page);
      out.nextOk = ok && e.hand === null && e.tray === before.tray;
    }
  } catch (e) {
    out.error = e.message;
  }
  await ctx.close();
  return out;
}

try {
  if (want('gesture')) {
    await gesture(PORTRAIT, LANDSCAPE, 'портрет → ландшафт');
    await gesture(LANDSCAPE, PORTRAIT, 'ландшафт → портрет');
  }
  if (want('slide')) await slide();
} finally {
  await browser.close();
  srv.close();
}
console.log(`\ne2e: проверок ${results.length}, провалов ${fails.length}`);
for (const f of fails) console.log('  ✗ ' + f);
process.exit(fails.length ? 1 : 0);
