// npm run shots — стенд кадров света (Ф2е). Playwright + Chromium SwiftShader по сборке build:measure (dist-measure/).
// Печатает таблицу: доля «выжженных» пикселей (все каналы ≥ BURN из 255) и контраст текста по сценам. PNG — в release/shots/ (не в git).
// Режимы диагноза: --diag прогоняет сцены с отключёнными источниками света (bloom, полусфера, окружение, лампа, Glow).
// Не телефон: SwiftShader считает тонмаппинг и bloom иначе, чем GPU телефона.
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { execSync } from 'node:child_process';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'release', 'shots');
const args = process.argv.slice(2);
const dist = resolve(args.includes('--dist') ? args[args.indexOf('--dist') + 1] : join(root, 'dist-measure'));
const flag = (n) => args.includes(n);
const val = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const tag = val('--tag', 'now');
// Вырез камеры (Ф3в): --safe — пресет (портрет сверху 47 и снизу 34, ландшафт слева и справа 47); --safe t,r,b,l — свои отступы, css px, для обеих раскладок.
// Страница получает ?safe=t,r,b,l (dev), стенд проверяет числом: кнопки, чипы, зоны и текст — внутри безопасной зоны.
const SAFE_ARG = val('--safe', null);
const SAFE_PRESET = { portrait: [47, 0, 34, 0], landscape: [0, 47, 0, 47] };
const SAFE_ON = flag('--safe');
const safeFor = (win) => (!SAFE_ON ? null : SAFE_ARG && /^[\d.]+(,[\d.]+){3}$/.test(SAFE_ARG) ? SAFE_ARG.split(',').map(Number) : SAFE_PRESET[win]);
// Детерминированный режим (по умолчанию): зерно, кадры фиксированным шагом, лампа и частицы стоят. --live — как раньше (живая сцена, шум)
const DET = flag('--live') ? 0 : Number(val('--det', '1'));
const COMPARE = val('--compare', null); // тег базы: попиксельное сравнение PNG с release/shots/<тег>-*.png
// Пороги стенда — из config.json → release.shots (R-19, v6); в коде их нет
const SHOTS = JSON.parse(readFileSync(join(root, 'config.json'), 'utf8')).release.shots;
// порог различия канала из 255 при сравнении кадров: config.json → release.shots.diff_level; --level — для ручного сравнения
const DIFF_LEVEL = Number(val('--level', SHOTS.diff_level));
const HI = SHOTS.haze_level; // «светлые» (дымка): все каналы ≥ haze_level — пересвет, который порог 250 не ловит (Neutral-тонмаппинг не отдаёт 250+); config.json → release.shots.haze_level (R-44, v13)
const BURN = SHOTS.burn_level; // порог «выжжено»: все каналы ≥ BURN из 255 (config.json → release.shots.burn_level)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain', '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
const THEMES = ['wood', 'wood_light', 'study_panels', 'study_graphite', 'kids_rainbows', 'kids_unicorns'];
// Ф3ж: --size WxH — одно произвольное окно вместо пары 360×640 / 712×360 (раскладка по соотношению сторон: ширина > высоты — ландшафт)
const SIZE_ARG = val('--size', null);
const SIZE = SIZE_ARG && /^\d+x\d+$/.test(SIZE_ARG) ? SIZE_ARG.split('x').map(Number) : null;
const WINDOWS = SIZE ? { [SIZE[0] > SIZE[1] ? 'landscape' : 'portrait']: SIZE } : { portrait: [360, 640], landscape: [712, 360] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- сравнение кадров: PNG двух тегов попиксельно (канал отличается больше DIFF_LEVEL из 255)
const DIFF = `
(async ({ a, b, level }) => {
  const load = async (x) => { const i = new Image(); i.src = 'data:image/png;base64,' + x; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
  const A = await load(a), B = await load(b);
  if (A.width !== B.width || A.height !== B.height) return { size: true };
  let n = 0; const d1 = A.data, d2 = B.data;
  for (let i = 0; i < d1.length; i += 4) if (Math.abs(d1[i] - d2[i]) > level || Math.abs(d1[i + 1] - d2[i + 1]) > level || Math.abs(d1[i + 2] - d2[i + 2]) > level) n++;
  return { n, total: A.width * A.height };
})`;
async function diffTags(page, baseTag, newTag, allow) {
  const files = readdirSync(outDir).filter((f) => f.startsWith(newTag + '-') && f.endsWith('.png'));
  let bad = 0, same = 0;
  for (const f of files) {
    const bf = baseTag + f.slice(newTag.length);
    if (!existsSync(join(outDir, bf))) { console.log(`  нет в базе: ${f}`); continue; }
    const r = await page.evaluate(`${DIFF}(${JSON.stringify({ a: readFileSync(join(outDir, bf)).toString('base64'), b: readFileSync(join(outDir, f)).toString('base64'), level: DIFF_LEVEL })})`);
    const name = f.slice(newTag.length + 1, -4);
    if (r.size) { console.log(`  ✗ ${name}: размеры разные`); bad++; }
    else if (r.n > 0) { const ok = allow.some((a) => name.includes(a)); console.log(`  ${ok ? '~ ожидаемо' : '✗'} ${name}: ${r.n} px (${((r.n / r.total) * 100).toFixed(2)} %)`); if (!ok) bad++; }
    else same++;
  }
  console.log(`сравнение ${baseTag} → ${newTag}: кадров ${files.length}, без отличий ${same}, с отличиями вне списка ${bad} (порог канала ${DIFF_LEVEL}/255)`);
  return bad;
}
const ALLOW = (val('--allow', '') || '').split(',').filter(Boolean); // кадры, где отличия ожидаемы (правки этой фазы)
if (flag('--diff')) { // npm run shots -- --diff <база>,<новый>: только сравнение готовых PNG
  const [a, b] = val('--diff', ',').split(',');
  const br = await chromium.launch(); const pg = await (await br.newContext()).newPage(); await pg.goto('about:blank');
  const bad = await diffTags(pg, a, b, ALLOW);
  await br.close();
  process.exit(bad ? 1 : 0);
}

if (!flag('--no-build') && !flag('--dist')) execSync('npx vite build --mode measure --outDir dist-measure', { cwd: root, stdio: 'ignore' });
if (!existsSync(join(dist, 'index.html'))) throw new Error('нет dist-measure/ — запусти без --no-build');
mkdirSync(outDir, { recursive: true });

function serve() {
  return new Promise((res) => {
    const srv = createServer((req, rsp) => {
      const url = new URL(req.url ?? '/', 'http://x');
      let p = normalize(join(dist, decodeURIComponent(url.pathname)));
      if (!p.startsWith(dist)) return void rsp.writeHead(403).end();
      if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
      if (!existsSync(p)) return void rsp.writeHead(404).end();
      rsp.writeHead(200, { 'Content-Type': MIME[extname(p)] ?? 'application/octet-stream' });
      createReadStream(p).pipe(rsp);
    });
    srv.listen(0, '127.0.0.1', () => res({ srv, origin: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// ---- анализ PNG в странице (канвас): прямоугольники → доля выжженных, средняя яркость, контраст текста
const ANALYZE = `
(async ({ b64, regions, texts }) => {
  const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const L = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
  const clip = (r) => { const x = Math.max(0, Math.floor(r[0])), y = Math.max(0, Math.floor(r[1])); return [x, y, Math.min(img.width, Math.ceil(r[0] + r[2])) - x, Math.min(img.height, Math.ceil(r[1] + r[3])) - y]; };
  const out = { regions: {}, texts: [] };
  for (const [name, rects] of Object.entries(regions)) {
    let n = 0, burn = 0, hi = 0, sum = 0, sq = 0;
    for (const r0 of rects) {
      const [x, y, w, h] = clip(r0); if (w <= 0 || h <= 0) continue;
      const d = g.getImageData(x, y, w, h).data;
      for (let i = 0; i < d.length; i += 4) { n++; if (d[i] >= ${BURN} && d[i + 1] >= ${BURN} && d[i + 2] >= ${BURN}) burn++; if (d[i] >= ${HI} && d[i + 1] >= ${HI} && d[i + 2] >= ${HI}) hi++; const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; sum += y; sq += y * y; }
    }
    out.regions[name] = n ? { burn: burn / n, hi: hi / n, mean: sum / n, sd: Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)), n } : null;
  }
  for (const t of texts) {
    const [x, y, w, h] = clip(t.rect); if (w <= 0 || h <= 0) continue;
    const d = g.getImageData(x, y, w, h).data;
    const tc = t.color; const tl = L(tc[0], tc[1], tc[2]);
    // фон под текстом: медиана яркости пикселей, далёких от цвета текста
    const ys = [];
    for (let i = 0; i < d.length; i += 4) { const dist = Math.abs(d[i] - tc[0]) + Math.abs(d[i + 1] - tc[1]) + Math.abs(d[i + 2] - tc[2]); if (dist > 90) ys.push(L(d[i], d[i + 1], d[i + 2])); }
    if (ys.length < 8) continue;
    ys.sort((a, b) => a - b);
    const bg = ys[ys.length >> 1];
    const hi = Math.max(tl, bg), lo = Math.min(tl, bg);
    out.texts.push({ text: t.text, contrast: (hi + 0.05) / (lo + 0.05) });
  }
  return out;
})`;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

let ctxLabel = '';
async function openScene(browser, origin, [w, h], query, win) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`   pageerror [${ctxLabel}]:`, String(e)));
  const sf = safeFor(win);
  await page.goto(`${origin}/index.html?${query}${DET ? '&det=' + DET : ''}${sf ? '&safe=' + sf.join(',') : ''}`);
  await page.waitForFunction(() => window.__shell?.ready === true, null, { timeout: 90000 });
  await adv(page, 1200);
  return { ctx, page };
}

// в det-режиме время идёт кадрами игры (detAdvance), а не часами браузера
const adv = (page, ms) => (DET ? page.evaluate((m) => window.__game.detAdvance(m), ms) : sleep(ms));
const frames = (page, n = 3) => DET ? page.evaluate((k) => window.__game.detAdvance(k * 1000 / 60), n) : page.evaluate((k) => new Promise((r) => { let i = 0; const f = () => (++i >= k ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

async function setup(page, scene) {
  await page.evaluate(async ({ scene, DET }) => {
    const sh = window.__shell, play = window.__play, game = window.__game;
    const wait = (ms) => (DET ? Promise.resolve(game.detAdvance(ms)) : new Promise((r) => setTimeout(r, ms)));
    if (scene.theme) await game.setTheme(scene.theme);
    if (scene.slide !== undefined) game.seekSlide(scene.slide); // ландшафт: точка переезда ящика (0 — «встряска», 1 — «работа»)
    if (scene.kind === 'menuProgress') {
      for (let l = 1; l <= 8; l++) await sh.d.profile.result(l, l % 3 === 0 ? 3 : (l % 3) || 2);
      sh.flow.state = { screen: 'menu', overlay: 'none', level: 1, zoom: null };
    }
    if (scene.kind === 'result') {
      play.tutorial = false;
      play.match.done = () => ({ kind: 'finished', stars: scene.stars, passed: true, newBest: true });
      play.match.stars = scene.stars;
      play.finish();
      await wait(3600);
    }
    if (scene.kind === 'reveal' || scene.kind === 'rareKept') {
      // R-33: результат ★3 с выпавшим изданием — «Крупно» (reveal) или блок после касания (rareKept); поля оболочки читаются напрямую
      play.tutorial = false;
      play.match.done = () => ({ kind: 'finished', stars: 3, passed: true, newBest: true });
      play.match.stars = 3;
      play.finish();
      await wait(3600);
      sh.offer = { phase: 'revealed', stars: 3, family: 'wood', chance: 0.3, edition: 'wood_2' };
      sh.reveal = scene.kind === 'reveal';
      await wait(300);
    }
    if (scene.kind === 'collection') {
      // «Моя полка»: у каждой темы разное число изданий (0…4), мелочь стоит на ярусе всегда
      const owned = sh.d.profile.save.collection.owned;
      owned.length = 0;
      owned.push('wood_1', 'wood_2', 'wood_3', 'wood_4', 'study_1', 'study_3');
      await wait(300);
    }
    if (scene.kind === 'shaken') {
      // Ф3ж: «после встряски» — встряска, выпуск и переезд ящика в «работу» (ландшафт); кадр базы до/после правок
      play.tutorial = false;
      play.shake();
      await wait(scene.settle);
    }
    if (scene.kind === 'seams') {
      // Ф3н: свет стыков — ур. 3 после встряски: все книги по эталону (стыки верны), затем вторая книга верхнего яруса — в конец яруса (часть стыков неверна)
      play.tutorial = false;
      play.shake();
      await wait(4000);
      const m = play.match;
      for (const sl of m.tutorialHints(999)) {
        if (!m.grab(sl.itemId)) continue;
        game.hideFromTray(sl.itemId);
        m.drop(sl.tier, Infinity);
      }
      const moved = m.shelf[0][1];
      if (moved && m.grab(moved.id)) m.drop(0, Infinity);
      play.relayoutShelf();
      await wait(800);
    }
    // Ф3н: баннер цели живёт config.ui.banner_ms по часам страницы — на кадре стенда (SwiftShader медленнее) держим его до снимка
    if (scene.banner && sh.banner) sh.banner.until = Number.MAX_SAFE_INTEGER;
    if (scene.kind === 'pause') sh.events.pause();
    if (scene.kind === 'consent') { sh.flow.send({ t: 'pause' }); sh.flow.send({ t: 'restart' }); }
    await wait(500);
  }, { scene, DET });
}


// Ф3и-3: книга в движении. Встряска, раскладка, поиск книги лучом (pickBody по сетке экрана) и настоящее касание мышью (Playwright → PointerEvent на холсте);
// время — только detAdvance (в det-режиме), поэтому кадр на нужной доле выезда и влёта один и тот же при каждом прогоне. Новых хуков в игре нет: читаются
// те же __game/__play (dev и build:measure), private-поля — напрямую, как в setup().
async function prepareTray(page, sc) {
  await page.evaluate(async ({ sc, DET }) => {
    const play = window.__play, game = window.__game;
    const wait = (ms) => (DET ? Promise.resolve(game.detAdvance(ms)) : new Promise((r) => setTimeout(r, ms)));
    if (sc.theme) await game.setTheme(sc.theme);
    if (sc.level !== 1) play.tutorial = false;
    play.shake();
    await wait(4000);
  }, { sc, DET });
}
/** Верхняя из видимых книг лотка (луч камеры по сетке экрана): css px. */
const FIND_BOOK = `(() => {
  const g = window.__game, play = window.__play, l = g.layout, [W, H] = l.window;
  const ids = new Set(play.match.trayIds);
  let best = null;
  for (let y = 4; y < H; y += 6) for (let x = 4; x < W; x += 6) {
    const id = g.pickBody(x * l.k, y * l.k);
    if (id !== null && ids.has(id) && (!best || y < best.y - 1 || (Math.abs(y - best.y) <= 1 && Math.abs(x - W / 2) < Math.abs(best.x - W / 2))) && y > 0) best = { id, x: x * l.k, y: y * l.k };
  }
  return best;
})()`;
async function driveBook(page, sc) {
  await prepareTray(page, sc);
  const book = await page.evaluate(FIND_BOOK);
  if (!book) throw new Error('книга в лотке не найдена лучом');
  const to = await page.evaluate(() => { // место постановки: ярус первой цели, x — середина полки (путь не нулевой)
    const play = window.__play, l = window.__game.layout, sh = l.zones.shelf;
    const m = play.match;
    const hint = m.tutorialHints(1)[0];
    const pos = hint ? (play.hints.length ? play.hintPos(0) : null) : null;
    const hp = pos ?? [sh[0] + sh[2] / 2, sh[1] + sh[3] * 0.5];
    return { hx: hp[0] * l.k, hy: hp[1] * l.k, dx: (sh[0] + sh[2] / 2) * l.k };
  });
  await page.mouse.move(book.x, book.y);
  await page.mouse.down();
  if (sc.kind === 'fly') {
    await adv(page, LIFT_MS + 20);
    await page.mouse.move(to.dx, to.hy, { steps: 4 });
    await frames(page, 2);
    await page.mouse.up();
    await adv(page, PLACE_MS * sc.frac); // доля пути влёта; кадр — без добавочных кадров (measure nFrames 0)
  } else {
    await adv(page, LIFT_MS); // книга выехала до конца: t = lift_ms
    if (sc.at === 'shelf') {
      await page.mouse.move(to.hx, to.hy, { steps: 3 });
      await frames(page, 1);
    }
  }
}
const IN_HAND = JSON.parse(readFileSync(join(root, 'assets/style.json'), 'utf8'));
const LIFT_MS = IN_HAND.geometry.in_hand_v23.lift_ms; // числа — из данных стиля, в стенде их нет
const HAND_PERIOD_MS = JSON.parse(readFileSync(join(root, 'config.json'), 'utf8')).tutorial.hand_period_ms;
const PLACE_MS = IN_HAND.motion.place_v23.flight_ms;


// рука обучения (ур. 1): призрачная рука идёт от лотка к первой цели; кадр — на 0,25 периода (рука у ящика), часы партии — play.clockMs
async function tutHand(page, sc) {
  await prepareTray(page, sc);
  await page.evaluate(({ T }) => {
    const play = window.__play, game = window.__game;
    const at = 0.25 * T, cur = play.clockMs % T;
    game.detAdvance(((at - cur) + T) % T);
  }, { T: HAND_PERIOD_MS });
}

// режимы диагноза: что отключить (в странице; private-поля читаются напрямую)
const KILL = {
  base: () => {},
  noBloom: (st) => { if (st.bloom) st.bloom.enabled = false; },
  noHemi: (st) => { st.hemi.intensity = 0; },
  noEnv: (st) => st.scene.traverse((o) => { const m = o.material; for (const x of Array.isArray(m) ? m : m ? [m] : []) if ('envMapIntensity' in x) x.envMapIntensity = 0; }),
  noLamp: (st) => { st.spot.intensity = 0; st.beamMat.uniforms.uStrength.value = 0; },
  noGlow: (_st, play) => { play.glow.mesh.visible = false; play.glow.update = () => {}; },
};

// Вырез: все нажимаемые элементы, чипы, зоны и текст кадра — внутри безопасной зоны (число, не глаз). Единицы раскладки — css px (k = 1 в окнах стенда; умножаем на k).
const SAFE_PROBE = `(() => {
  const g = window.__game, l = g.layout, sh = window.__shell, play = window.__play, k = l.k;
  const [sx, sy, sw, sh_] = l.safe.map((v) => v * k);
  const items = [];
  const add = (name, r) => { if (r && r[2] > 0 && r[3] > 0) items.push({ name, r: [r[0] * k, r[1] * k, r[2] * k, r[3] * k] }); };
  const st = sh.flow.state;
  const onGame = st.screen === 'game';
  if (onGame) {
    for (const z of ['shelf', 'tray', 'top_bar', 'buttons']) add('зона ' + z, l.zones[z]);
    const hud = play.hud, rr = hud.rects;
    const result = play.finaleMs >= 0 && hud.res && play.resultShown > 0;
    if (!result) {
      add('пауза', rr.pause); add('звук', rr.sound);
      (hud.state?.goals ?? []).forEach((_, i) => add('чип ' + (i + 1), rr.chips[i]));
      if (play.rewardsShown?.hint) add('награда: подсказка', rr.adHint);
      if (play.rewardsShown?.reshake) add('награда: ещё встряска', rr.adReshake);
      add('главная кнопка', play.rewardsShown?.hint || play.rewardsShown?.reshake ? rr.primary : rr.primarySolo);
    } else {
      const rs = hud.res;
      add('панель результата', rs.panel); rs.stars.forEach((r, i) => add('звезда ' + (i + 1), r));
      add('«Дальше»', rs.next); add('«Ещё раз»', rs.again);
    }
  }
  (sh.kit.hits ?? []).forEach((h, i) => add('нажимаемое ' + (i + 1), h.rect));
  const v = sh.kit.lastView;
  for (const t of v ? v.texts : []) {
    if (!t.text.trim()) continue;
    const w = Math.min(t.maxW ?? t.text.length * t.size * 0.6, t.text.length * t.size * 0.62), h = t.size * 1.2;
    const x = t.align === 'left' ? t.cx : t.align === 'right' ? t.cx - w : t.cx - w / 2;
    items.push({ name: 'текст «' + t.text.slice(0, 24) + '»', r: [x, t.cy - h / 2, w, h] });
  }
  const E = 0.5;
  const out = items.filter(({ r }) => r[0] < sx - E || r[1] < sy - E || r[0] + r[2] > sx + sw + E || r[1] + r[3] > sy + sh_ + E);
  return { safe: [sx, sy, sw, sh_], window: l.window, checked: items.length, outside: out.map((o) => ({ name: o.name, r: o.r.map((v) => Math.round(v * 10) / 10) })) };
})()`;

async function measure(page, shotsPage, name, win, mode, nFrames = 4) {
  if (mode !== 'base') {
    await page.evaluate(`(() => { const st = window.__game.stage, play = window.__play; (${KILL[mode].toString()})(st, play); })()`);
  }
  if (nFrames > 0) await frames(page, nFrames);
  const safeCheck = SAFE_ON ? await page.evaluate(SAFE_PROBE) : null;
  const png = await page.screenshot({ type: 'png' });
  writeFileSync(join(outDir, `${tag}-${name}-${win}${SIZE ? "-" + SIZE.join("x") : ""}${mode === 'base' ? '' : '-' + mode}.png`), png);
  const info = await page.evaluate(() => {
    const g = window.__game, sh = window.__shell, kit = sh.kit, l = g.layout;
    const v = kit.lastView;
    return {
      window: l.window, shelf: l.zones.shelf, tray: l.zones.tray ?? null,
      hits: (kit.hits ?? []).map((h) => h.rect), texts: v ? v.texts.map((t) => ({ text: t.text, cx: t.cx, cy: t.cy, size: t.size, color: t.color, maxW: t.maxW ?? null, align: t.align ?? 'center' })) : [],
      screen: sh.flow.state.screen + '/' + sh.flow.state.overlay,
    };
  });
  const [W] = info.window;
  const textRects = info.texts.map((t) => {
    const w = Math.min(t.maxW ?? t.text.length * t.size * 0.6, t.text.length * t.size * 0.62), h = t.size * 1.2;
    const x = t.align === 'left' ? t.cx : t.align === 'right' ? t.cx - w : t.cx - w / 2;
    return { text: t.text, color: hex(t.color), rect: [x, t.cy - h / 2, w, h] };
  });
  const regions = { plaques: [...info.hits, ...textRects.map((t) => [t.rect[0] - 10, t.rect[1] - 8, t.rect[2] + 20, t.rect[3] + 16])] };
  if (name.startsWith('game_')) { // и game_<тема>@t…, game_hand_…, game_fly_…
    const s = info.shelf;
    regions.shelf = [s]; // доски и книги в зоне полки (раздельно не разделить без ID-прохода — см. отчёт)
    regions.wall = [[0, 0, W, s[1]], [0, s[1], s[0], s[3]], [s[0] + s[2], s[1], W - s[0] - s[2], s[3]]];
  }
  const res = await shotsPage.evaluate(`${ANALYZE}(${JSON.stringify({ b64: png.toString('base64'), regions, texts: textRects.filter((t) => t.text.trim()) })})`);
  return { ...res, screen: info.screen, safeCheck };
}

const pct = (v) => (v == null ? '   — ' : (v.burn * 100).toFixed(1).padStart(5) + '%');
const SCENES = [
  { name: 'menu_clean', q: 'fresh=1&screen=menu', kind: 'menu' },
  { name: 'menu_progress', q: 'fresh=1&screen=menu', kind: 'menuProgress' },
  ...THEMES.map((t) => ({ name: `game_${t}`, q: 'fresh=1&level=2', kind: 'game', theme: t })),
  ...[1, 2, 3].map((s) => ({ name: `result_s${s}`, q: 'fresh=1&level=1', kind: 'result', stars: s })),
  // Ф2з: ландшафт в положении «встряска» и в трёх точках переезда (только ландшафт)
  ...THEMES.map((t) => ({ name: `game_${t}@t0`, q: 'fresh=1&level=2', kind: 'game', theme: t, slide: 0, only: 'landscape' })),
  ...[0.25, 0.5, 0.75].map((s) => ({ name: `game_wood@t${s * 100}`, q: 'fresh=1&level=2', kind: 'game', theme: 'wood', slide: s, only: 'landscape' })),
  // R-33: «Крупно» и после закрытия (rare_kept); «Моя полка» с мелочами по темам — обе раскладки
  { name: 'result_reveal', q: 'fresh=1&level=1', kind: 'reveal' },
  { name: 'result_rare_kept', q: 'fresh=1&level=1', kind: 'rareKept' },
  // R-35 (v20): заголовок «My Shelf» теперь на плашке и проходит порог — без пометки. Детская тема: «Play» (кнопка-акцент) в ландшафте 4,35 < 4,5 —
  // известное отступление (предел палитры R-19, принято Ильясом 25.11.2026, STYLE «Свет экранов и плашек»): помечен только текст «Play» этой сцены
  { name: 'collection', q: 'fresh=1&screen=collection', kind: 'collection' },
  { name: 'collection_kids_rainbows', q: 'fresh=1&screen=collection', kind: 'collection', theme: 'kids_rainbows', contrastKnown: ['Play'] },
  // Ф3ж: база кадров до правок — ур. 1, 3, 8 до и после встряски (в имени окно: --size WxH; тег — --tag)
  ...[1, 3, 8].flatMap((l) => [{ name: `lvl${l}_start`, q: `fresh=1&level=${l}`, kind: 'game' }, { name: `lvl${l}_shaken`, q: `fresh=1&level=${l}`, kind: 'shaken', settle: 4000 }]),
  // Ф3и-3: книга в движении. «В руке» — выехала до конца (t = lift_ms): над ящиком и над полкой; ур. 1 (рука обучения) и ур. 3; «влёт» — доли пути 0,25 / 0,5 / 0,75
  ...[1, 3].flatMap((l) => ['wood', 'kids_unicorns'].map((t) => ({ name: `game_hand_l${l}_${t}_tray`, q: `fresh=1&level=${l}`, kind: 'hand', level: l, theme: t, at: 'tray', nFrames: 0 }))),
  ...[1, 3].map((l) => ({ name: `game_hand_l${l}_wood_shelf`, q: `fresh=1&level=${l}`, kind: 'hand', level: l, theme: 'wood', at: 'shelf', nFrames: 0 })),
  ...[0.25, 0.5, 0.75].map((f) => ({ name: `game_fly_wood_f${f * 100}`, q: 'fresh=1&level=1', kind: 'fly', level: 1, theme: 'wood', frac: f, nFrames: 0 })),
  { name: 'game_tuthand_l1_wood', q: 'fresh=1&level=1', kind: 'tuthand', level: 1, theme: 'wood', nFrames: 0 },
  // Ф3н: чип с примером цели и баннер (ур. 2–6 по seen_goals; на 1, 7, 12 баннера нет); свет стыков в шести темах (профиль — --profile)
  ...[1, 2, 3, 4, 5, 6, 7, 12].map((l) => ({ name: `f3n_goal_l${l}`, q: `fresh=1&level=${l}`, kind: 'game', banner: true })),
  ...THEMES.map((t) => ({ name: `f3n_seams_${t}`, q: 'fresh=1&level=3', kind: 'seams', theme: t })),
  { name: 'pause', q: 'fresh=1&level=2', kind: 'pause' },
  { name: 'consent', q: 'fresh=1&level=2', kind: 'consent' },
];

const only = val('--only', null);
const onlyWin = val('--win', null);
const profile = val('--profile', null); // full | lite | off: профиль качества на время кадра
const modes = flag('--diag') ? Object.keys(KILL) : ['base'];
const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const shotsPage = await (await browser.newContext()).newPage();
await shotsPage.goto('about:blank');
const rows = [];
const safeRows = [];
for (const sc of SCENES) {
  if (only && !only.split(',').some((o) => sc.name.includes(o))) continue;
  for (const [win, size] of Object.entries(WINDOWS)) {
    if (onlyWin && win !== onlyWin) continue;
    if (sc.only && sc.only !== win) continue;
    for (const mode of modes) {
      ctxLabel = `${sc.name} ${win} ${mode}`;
      const { ctx, page } = await openScene(browser, origin, size, sc.q, win);
      try {
        if (profile) await page.evaluate((p) => window.__game.setProfile(p, true), profile);
        if (sc.kind === 'hand' || sc.kind === 'fly') await driveBook(page, sc);
        else if (sc.kind === 'tuthand') await tutHand(page, sc);
        else await setup(page, sc);
        const r = await measure(page, shotsPage, sc.name, win, mode, sc.nFrames ?? 4);
        const knownTexts = sc.contrastKnown ?? []; // тексты с известным отступлением (только они, не вся сцена)
        const ordinary = r.texts.filter((t) => !knownTexts.includes(t.text));
        const knownLow = r.texts.filter((t) => knownTexts.includes(t.text) && t.contrast < SHOTS.contrast_min);
        const worst = ordinary.length ? ordinary.reduce((a, b) => (b.contrast < a.contrast ? b : a)) : null;
        const minC = worst ? worst.contrast : null;
        if (r.safeCheck) safeRows.push({ scene: sc.name, win, ...r.safeCheck });
        rows.push({ knownLow, scene: sc.name, win, mode, worst: worst?.text ?? '', plaques: r.regions.plaques, shelf: r.regions.shelf, wall: r.regions.wall, minC, mean: r.regions.shelf?.mean ?? null, wallMean: r.regions.wall?.mean ?? null });
      } catch (e) {
        console.log(`   ✗ ${sc.name} ${win} ${mode}: ${e.message.split('\n')[0]}`);
      }
      await ctx.close();
    }
  }
}
const p1 = (v) => (v == null ? '   — ' : (v.hi * 100).toFixed(1).padStart(5) + '%');
console.log('\nсцена               окно       режим    выжж≥250 плашки/полка/стена   светл≥235 плашки/полка/стена   ярк. полка/стена  σ полка  мин.контраст (текст)');
for (const r of rows) console.log(`${r.scene.padEnd(19)} ${r.win.padEnd(10)} ${r.mode.padEnd(8)} ${pct(r.plaques)} ${pct(r.shelf)} ${pct(r.wall)}     ${p1(r.plaques)} ${p1(r.shelf)} ${p1(r.wall)}     ${r.mean == null ? '—' : r.mean.toFixed(0)} / ${r.wallMean == null ? '—' : r.wallMean.toFixed(0)}   ${r.shelf ? r.shelf.sd.toFixed(0) : '—'}   ${r.minC == null ? '—' : r.minC.toFixed(2)} («${r.worst}»)`);
writeFileSync(join(outDir, `${tag}.json`), JSON.stringify(rows, null, 1));
if (SAFE_ON) {
  console.log('\nвырез камеры: проверка числом (элементы внутри безопасной зоны)');
  for (const r of safeRows) console.log(`  ${r.outside.length ? '✗' : '✓'} ${r.scene.padEnd(18)} ${r.win.padEnd(10)} окно ${r.window.join('×')}, зона [${r.safe.map((v) => Math.round(v)).join(', ')}], элементов ${r.checked}${r.outside.length ? ', вне зоны: ' + r.outside.map((o) => `${o.name} [${o.r.join(', ')}]`).join('; ') : ''}`);
  writeFileSync(join(outDir, `${tag}-safe.json`), JSON.stringify(safeRows, null, 1));
  if (safeRows.some((r) => r.outside.length)) process.exitCode = 1;
}
// пороги из config.json → release.shots: доля выжженных пикселей в плашках, полке и стене и контраст текста
const bad = [];
const known = [];
for (const r of rows) {
  for (const [reg, v] of [['плашки', r.plaques], ['полка', r.shelf], ['стена', r.wall]]) if (v && v.burn > SHOTS.burn_max) bad.push(`${r.scene} ${r.win} ${r.mode}: ${reg} выжжено ${(v.burn * 100).toFixed(2)}% > ${(SHOTS.burn_max * 100).toFixed(2)}%`);
  for (const [reg, v] of [['полка', r.shelf], ['стена', r.wall]]) if (v && v.hi > SHOTS.haze_max) bad.push(`${r.scene} ${r.win} ${r.mode}: ${reg} дымка ≥${SHOTS.haze_level} ${(v.hi * 100).toFixed(1)}% > ${(SHOTS.haze_max * 100).toFixed(1)}%`);
  for (const t of r.knownLow ?? []) known.push(`${r.scene} ${r.win}: контраст «${t.text}» ${t.contrast.toFixed(2)} < ${SHOTS.contrast_min} — известное отступление (предел палитры R-19, принято 25.11.2026), не считается`);
  if (r.minC != null && r.minC < SHOTS.contrast_min) bad.push(`${r.scene} ${r.win} ${r.mode}: контраст «${r.worst}» ${r.minC.toFixed(2)} < ${SHOTS.contrast_min}`);
}
for (const k of known) console.log('  ~ ' + k);
console.log(`\nпороги config.json → release.shots: burn_level ${SHOTS.burn_level}, burn_max ${SHOTS.burn_max}, haze_level ${SHOTS.haze_level}, haze_max ${SHOTS.haze_max}, contrast_min ${SHOTS.contrast_min}`);
console.log(`\nPNG и ${tag}.json — release/shots/ (burn ≥ ${BURN}/255 по всем каналам; SwiftShader, не телефон)`);
let diffBad = 0;
if (COMPARE) { console.log(''); diffBad = await diffTags(shotsPage, COMPARE, tag, ALLOW); }
await browser.close();
srv.close();
if (diffBad) process.exitCode = 1;
if (bad.length) {
  console.log(`\n✗ порогов превышено: ${bad.length}`);
  for (const b of bad) console.log('  ' + b);
  process.exitCode = 1;
} else console.log('\n✓ пороги выдержаны');
