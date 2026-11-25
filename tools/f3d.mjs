// Ф3д: замеры стендом по сборке build:measure (dist-measure/). Подкоманды: calls (вызовы кадра по экранам).
// Запуск: node tools/f3d.mjs calls [--no-build]. Не телефон: Chromium SwiftShader.
import { createReadStream, existsSync, statSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { execSync } from 'node:child_process';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist-measure');
const args = process.argv.slice(2);
const cmd = args[0];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
const WINDOWS = { portrait: [360, 640], landscape: [712, 360] };
if (!args.includes('--no-build')) execSync('npx vite build --mode measure --outDir dist-measure', { cwd: root, stdio: 'ignore' });
mkdirSync(join(root, 'release', 'f3d'), { recursive: true });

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

async function open(query, size) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('   pageerror:', String(e)));
  await page.goto(`${origin}/index.html?${query}&det=1`);
  await page.waitForFunction(() => window.__shell?.ready === true, null, { timeout: 90000 });
  await page.evaluate((m) => window.__game.detAdvance(m), 1200);
  return { ctx, page };
}

// Вызовы и треугольники одного кадра: тень + сцена + пост, как в игре (renderer.info, autoReset выключен)
const CALLS = () => {
  const st = window.__game.stage, r = st.renderer;
  r.info.autoReset = false;
  const take = (f) => { r.info.reset(); f(); return { calls: r.info.render.calls, tris: r.info.render.triangles }; };
  st.renderer.shadowMap.needsUpdate = true;
  const full = take(() => st.render());
  const prev = r.shadowMap.enabled; r.shadowMap.enabled = false;
  const main = take(() => r.render(st.scene, st.camera));
  r.shadowMap.enabled = prev;
  r.info.autoReset = true;
  return { full, main };
};

const ALL12 = ['wood_1', 'wood_2', 'wood_3', 'wood_4', 'study_1', 'study_2', 'study_3', 'study_4', 'kids_1', 'kids_2', 'kids_3', 'kids_4'];

if (cmd === 'calls') {
  const rows = [];
  for (const [win, size] of Object.entries(WINDOWS)) {
    for (const sc of ['menu', 'collection12', 'result15']) {
      const q = sc === 'collection12' ? 'fresh=1&screen=collection' : sc === 'menu' ? 'fresh=1&screen=menu' : 'fresh=1&level=15';
      const { ctx, page } = await open(q, size);
      await page.evaluate(async ({ sc, ALL12 }) => {
        const sh = window.__shell, play = window.__play, game = window.__game;
        const wait = (ms) => game.detAdvance(ms);
        if (sc === 'collection12') {
          const o = sh.d.profile.save.collection.owned; o.length = 0; o.push(...ALL12);
          await wait(300);
        }
        if (sc === 'result15') {
          play.tutorial = false;
          play.match.done = () => ({ kind: 'finished', stars: 3, passed: true, newBest: true });
          play.match.stars = 3;
          play.finish();
          await wait(3600);
        }
        await wait(500);
      }, { sc, ALL12 });
      const r = await page.evaluate(CALLS);
      const screen = await page.evaluate(() => window.__shell.flow.state.screen + '/' + window.__shell.flow.state.overlay);
      const budget = await page.evaluate(() => 0);
      rows.push({ sc, win, screen, ...r });
      console.log(`${sc.padEnd(13)} ${win.padEnd(9)} ${screen.padEnd(14)} кадр: ${r.full.calls} выз / ${r.full.tris} треуг.; основной: ${r.main.calls} / ${r.main.tris}`);
      await ctx.close();
    }
  }
  writeFileSync(join(root, 'release', 'f3d', 'calls.json'), JSON.stringify(rows, null, 1));
}

if (cmd === 'overflow') {
  // перелив кучи (u, из tests/physics/f3d-overflow.test.ts) → логические px раскладки «работа» через камеру игры; против чипов и кнопок верхней панели
  const data = JSON.parse(readFileSync(join(root, 'release', 'f3d', 'overflow.json'), 'utf8'));
  const wins = { '712x360': [712, 360], '844x390': [844, 390], '915x412': [915, 412], '568x320': [568, 320], '640x360': [640, 360] };
  const report = [];
  for (const [name, size] of Object.entries(wins)) {
    for (const pos of [1, 0]) { // 1 — «работа» (кучу видит игрок), 0 — «встряска»
      const { ctx, page } = await open('fresh=1&level=12', size);
      const r = await page.evaluate(async ({ data, pos }) => {
        const g = window.__game, play = window.__play;
        g.seekSlide(pos);
        g.detAdvance(200);
        const st = g.stage, l = g.layout;
        const rects = play.hud.rects;
        const tr = { W: 379, rim: 215 };
        const proj = (ov) => {
          let top = Infinity, xs = [];
          for (const x of [-tr.W / 2, 0, tr.W / 2]) for (const z of [69, 189]) { const [px, py] = st.trayToLayoutPx(x, tr.rim + ov, z); top = Math.min(top, py); xs.push(px); }
          return { top, x0: Math.min(...xs), x1: Math.max(...xs) };
        };
        const base = proj(0);
        const chips = rects.chips.map((c) => ({ bottom: c[1] + c[3], x0: c[0], x1: c[0] + c[2] }));
        const bars = [...chips, { bottom: rects.pause[1] + rects.pause[3], x0: rects.pause[0], x1: rects.pause[0] + rects.pause[2] }, { bottom: rects.sound[1] + rects.sound[3], x0: rects.sound[0], x1: rects.sound[0] + rects.sound[2] }];
        const hits = (top, x0, x1) => bars.filter((b) => top < b.bottom && x1 > b.x0 && x0 < b.x1).length;
        const out = { k: l.k, position: l.position, rimTop: base.top, trayX: [base.x0, base.x1], chipBottomMax: Math.max(...bars.map((b) => b.bottom)), chips: chips.map((c) => [c.x0, c.x1, c.bottom]), levels: {} };
        for (const [lv, arr] of Object.entries(data)) {
          const tops = arr.map((ov) => proj(ov).top);
          const overlap = arr.filter((ov) => { const p = proj(ov); return hits(p.top, p.x0, p.x1) > 0; }).length;
          const risePx = arr.map((ov) => base.top - proj(ov).top);
          out.levels[lv] = { n: arr.length, above: arr.filter((x) => x > 0).length, maxOverU: Math.max(...arr), maxRisePx: Math.max(...risePx), minTop: Math.min(...tops), overlap };
        }
        return out;
      }, { data, pos });
      report.push({ win: name, pos, ...r });
      if (Object.values(r.levels).some((v) => v.overlap > 0)) process.exitCode = 1; // тело перекрыло нажимаемый элемент — провал стенда
      console.log(`${name} ${pos ? 'работа ' : 'встряска'} k=${r.k.toFixed(2)} кромка ящика y=${r.rimTop.toFixed(1)} низ чипов/кнопок y=${r.chipBottomMax.toFixed(1)} запас ${(r.rimTop - r.chipBottomMax).toFixed(1)} лог.px; ящик x ${r.trayX.map((v) => v.toFixed(0)).join('…')}; чипы ${r.chips.map((c) => `[${c[0].toFixed(0)}…${c[1].toFixed(0)}]`).join(' ')}`);
      for (const [lv, v] of Object.entries(r.levels)) console.log(`   ур.${lv}: выше края ${v.above}/${v.n}, макс. перелив ${v.maxOverU.toFixed(1)} u, подъём макс. ${v.maxRisePx.toFixed(1)} лог.px, верх y=${v.minTop.toFixed(1)}, перекрыли чип/кнопку: ${v.overlap}`);
      await ctx.close();
    }
  }
  writeFileSync(join(root, 'release', 'f3d', 'overflow-screen.json'), JSON.stringify(report, null, 1));
}
await browser.close();
srv.close();
