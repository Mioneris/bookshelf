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
const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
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
if (cmd === 'mug') {
  // кружка в куче: кадр крупно (3×) вокруг тела item_mug после сна; зазор — глубина GLB против коллайдера
  const out = join(root, 'reports', 'F3d');
  mkdirSync(out, { recursive: true });
  let found = 0;
  for (let seed = 1; seed <= 60 && found < 3; seed++) {
    const level = [12, 15, 9][found];
    const ctx = await browser.newContext({ viewport: { width: 712, height: 360 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.goto(`${origin}/index.html?fresh=1&level=${level}&det=${seed}`);
    await page.waitForFunction(() => window.__shell?.ready === true, null, { timeout: 90000 });
    await page.evaluate(() => window.__game.detAdvance(1200));
    const hasMug = await page.evaluate(() => window.__play.match.set.trinkets.some((t) => t.ref === 'mug'));
    if (!hasMug) { await ctx.close(); continue; }
    found++;
    const info = await page.evaluate(async () => {
      const g = window.__game, play = window.__play;
      play.tutorial = false;
      const set = play.match.set;
      const mug = set.trinkets.find((t) => t.ref === 'mug');
      g.shake(7);
      for (let i = 0; i < 12; i++) g.detAdvance(1000);
      g.seekSlide(1); g.detAdvance(1500);
      const rec = g.tray.bodies.get(mug.id);
      if (!rec) return { err: 'нет тела кружки' };
      const t = rec.body.translation(), m = g.tray.m;
      const [x, y] = g.stage.trayToLayoutPx(t.x / m, t.y / m, t.z / m);
      return { id: mug.id, box: rec.spec.box, pos: [t.x / m, t.y / m, t.z / m], px: [x * g.layout.k, y * g.layout.k] };
    });
    if (info.err) { console.log(`ур.${level}: ${info.err}`); await ctx.close(); continue; }
    const [cx, cy] = info.px;
    await page.screenshot({ path: join(out, `mug_l${level}.png`), clip: { x: Math.max(0, cx - 60), y: Math.max(0, cy - 50), width: 120, height: 100 }, timeout: 120000 });
    console.log(`ур.${level}: кружка id ${info.id}, коллайдер ${info.box.map((v) => v.toFixed(1)).join('×')} u, центр (${info.pos.map((v) => v.toFixed(0)).join(', ')}) u, экран ${cx.toFixed(0)},${cy.toFixed(0)} px → reports/F3d/mug_l${level}.png`);
    await ctx.close();
  }
}
if (cmd === 'sheet') {
  // лист кадров для Ильяса: меню, результат, пауза, «Моя полка» (12 изданий), 15 иконок, 12 изданий «Крупно»; обе раскладки, светлая (wood_light) и тёмная (wood) темы
  const out = join(root, 'reports', 'F3d', 'sheet');
  mkdirSync(out, { recursive: true });
  const style = JSON.parse(readFileSync(join(root, 'assets', 'style.json'), 'utf8'));
  const EDS = style.rare.editions.map((e) => e.id);
  const ICONS = style.ui.icons.list;
  const compose = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  await compose.goto('about:blank');
  for (const [win, size] of Object.entries(WINDOWS)) {
    for (const theme of ['wood_light', 'wood']) {
      const tag = `${win}_${theme === 'wood' ? 'dark' : 'light'}`;
      const ONLY = process.env.SHEET_ONLY;
      const shot = async (name, query, setup) => {
        if (ONLY && name !== ONLY) return;
        const { ctx, page } = await open(query, size);
        await page.evaluate(async (th) => { await window.__game.setTheme(th); window.__game.detAdvance(400); }, theme);
        await page.evaluate(setup.fn, setup.arg);
        await page.evaluate(() => window.__game.detAdvance(600));
        const png = await page.screenshot({ type: 'png', timeout: 120000 });
        writeFileSync(join(out, `${name}_${tag}.png`), png);
        await ctx.close();
      };
      await shot('menu', 'fresh=1&screen=menu', { fn: () => {} });
      await shot('result', 'fresh=1&level=1', { fn: async () => { const play = window.__play, game = window.__game; play.tutorial = false; play.match.done = () => ({ kind: 'finished', stars: 2, passed: true, newBest: true }); play.match.stars = 2; play.finish(); game.detAdvance(3600); } });
      await shot('pause', 'fresh=1&level=2', { fn: () => window.__shell.events.pause() });
      await shot('collection', 'fresh=1&screen=collection', { fn: (eds) => { const o = window.__shell.d.profile.save.collection.owned; o.length = 0; o.push(...eds); }, arg: EDS });
      // 15 иконок: свой вид из моделей icon_<имя> поверх меню (шаблон — первая модель вида)
      await shot('icons', 'fresh=1&screen=menu', { fn: (names) => {
        const sh = window.__shell, g = window.__game, l = g.layout;
        const tmpl = sh.kit.lastView.models[0];
        const [W, H] = l.window; const cols = W > H ? 5 : 3, rows = Math.ceil(names.length / cols);
        const models = names.map((n, i) => ({ ...tmpl, model: 'icon_' + n, merge: false, cx: ((i % cols) + 0.5) * (W / cols), cy: (Math.floor(i / cols) + 0.5) * (H / rows), scale: 2.2, sx: undefined, sy: undefined, alpha: undefined, tint: undefined }));
        sh.kit.show({ models, texts: [], hits: [], rects: [], dim: null }, l);
        sh.kit.show = () => {}; // оболочка не перерисует вид поверх листа
        g.stage.render();
      }, arg: ICONS });
      if (ONLY && ONLY !== 'rare') continue;
      // 12 изданий «Крупно»: одна страница, издания по очереди (поля оболочки читаются напрямую, как в стенде shots)
      const { ctx, page } = await open('fresh=1&level=1', size);
      await page.evaluate(async (th) => { await window.__game.setTheme(th); }, theme);
      await page.evaluate(() => { const play = window.__play, game = window.__game; play.tutorial = false; play.match.done = () => ({ kind: 'finished', stars: 3, passed: true, newBest: true }); play.match.stars = 3; play.finish(); game.detAdvance(3600); });
      const pngs = [];
      for (const ed of EDS) {
        await page.evaluate((ed) => { const sh = window.__shell; sh.offer = { phase: 'revealed', stars: 3, family: ed.split('_')[0], chance: 0.3, edition: ed }; sh.reveal = true; window.__game.detAdvance(900); }, ed);
        pngs.push((await page.screenshot({ type: 'png', timeout: 120000 })).toString('base64'));
      }
      await ctx.close();
      const sheetPng = await compose.evaluate(async ({ pngs, w, h }) => {
        const cols = w > h ? 4 : 6, rows = Math.ceil(pngs.length / cols), sc = w > h ? 0.5 : 0.4;
        const c = document.createElement('canvas'); c.width = Math.round(cols * w * sc); c.height = Math.round(rows * h * sc);
        const g = c.getContext('2d');
        for (let i = 0; i < pngs.length; i++) { const im = new Image(); im.src = 'data:image/png;base64,' + pngs[i]; await im.decode(); g.drawImage(im, (i % cols) * w * sc, Math.floor(i / cols) * h * sc, w * sc, h * sc); }
        return c.toDataURL('image/png').split(',')[1];
      }, { pngs, w: size[0], h: size[1] });
      writeFileSync(join(out, `rare_${tag}.png`), Buffer.from(sheetPng, 'base64'));
      console.log(`лист ${tag}: menu, result, pause, collection, icons, rare (12) → reports/F3d/sheet/`);
    }
  }
}
if (cmd === 'load') {
  // вес и время до готовности: файлы, запрошенные до shell.ready (≈ game_ready), по частям; gzip считаем отдельно (платформа отдаёт со сжатием)
  const { gzipSync } = await import('node:zlib');
  const part = (u) => /playgama-bridge/.test(u) ? 'Bridge' : /\.glb$/.test(u) ? 'GLB' : /\.js$/.test(u) ? 'JS (с wasm)' : /\.wasm$/.test(u) ? 'wasm' : /\.(woff2)$/.test(u) ? 'шрифты' : /\.(webp|png)$/.test(u) ? 'текстуры' : /\.json$/.test(u) ? 'JSON' : /\.(ogg|mp3)$/.test(u) ? 'звук' : /index\.html/.test(u) ? 'html' : 'прочее';
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 640 } });
    const page = await ctx.newPage();
    const got = [];
    page.on('response', (r) => { const u = new URL(r.url()); got.push({ path: u.pathname, t: Date.now() }); });
    const t0 = Date.now();
    await page.goto(`${origin}/index.html?fresh=1`);
    await page.waitForFunction(() => window.__shell?.ready === true, null, { timeout: 90000, polling: 20 });
    const ready = Date.now() - t0;
    const mark = Date.now();
    await sleepMs(2500); // хвост загрузки после ready — звук и прочее
    const before = got.filter((g) => g.t <= mark), after = got.filter((g) => g.t > mark);
    const size = (g) => { const f = join(dist, g.path === '/' ? 'index.html' : g.path.slice(1)); return existsSync(f) ? { raw: statSync(f).size, gz: gzipSync(readFileSync(f)).length } : { raw: 0, gz: 0 }; };
    const agg = {};
    for (const g of before) { const k = part(g.path); const z = size(g); agg[k] = agg[k] ?? { n: 0, raw: 0, gz: 0 }; agg[k].n++; agg[k].raw += z.raw; agg[k].gz += z.gz; }
    const afterAgg = {};
    for (const g of after) { const k = part(g.path); const z = size(g); afterAgg[k] = afterAgg[k] ?? { n: 0, raw: 0, gz: 0 }; afterAgg[k].n++; afterAgg[k].raw += z.raw; afterAgg[k].gz += z.gz; }
    runs.push({ ready, agg, afterAgg });
    console.log(`прогон ${i + 1}: до shell.ready ${ready} мс (SwiftShader, локально без сети)`);
    await ctx.close();
  }
  const r = runs[1];
  let traw = 0, tgz = 0;
  for (const [k, v] of Object.entries(r.agg)) { traw += v.raw; tgz += v.gz; console.log(`  до ready: ${k.padEnd(12)} ${String(v.n).padStart(3)} ф. ${(v.raw / 1024).toFixed(0).padStart(6)} КБ  gzip ${(v.gz / 1024).toFixed(0).padStart(6)} КБ`); }
  console.log(`  до ready всего: ${(traw / 1048576).toFixed(2)} МБ, gzip ${(tgz / 1048576).toFixed(2)} МБ; времена: ${runs.map((x) => x.ready).join(' / ')} мс`);
  for (const [k, v] of Object.entries(r.afterAgg)) console.log(`  после ready: ${k.padEnd(12)} ${v.n} ф. ${(v.raw / 1024).toFixed(0)} КБ`);
  writeFileSync(join(root, 'release', 'f3d', 'load.json'), JSON.stringify(runs, null, 1));
}
await browser.close();
srv.close();
