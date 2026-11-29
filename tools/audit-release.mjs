// npm run audit:release — чёрный ящик: Playwright по dist/ (PLATFORM §8.1). Игру не знает, смотрит снаружи.
// Два прогона: (1) с настоящим Bridge в локальном режиме (mock) — старт, консоль, запросы, размеры, поворот;
// (2) с подменой playgama-bridge.js на управляемый двойник — события платформы, чужая реклама, сейв, звук.
// Подмена только в браузере аудита: файл в dist/ не меняется (его побайтно проверяет pack).
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argDist = process.argv.indexOf('--dist');
const dist = resolve(argDist > 0 ? process.argv[argDist + 1] : join(root, 'dist'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain', '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg' };
const READY_MS = 45000;

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? ' ✓' : ' ✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};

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

// наблюдатели в странице: кадры, звук, Web Storage, IndexedDB, cookies
const WATCH = `
(() => {
  const w = window;
  w.__a = { raf: 0, audioCtx: 0, mediaPlay: 0, webStorage: 0, idb: 0, cookie: 0, marker: 1 };
  w.__ctxs = [];
  w.__media = [];
  const raf = w.requestAnimationFrame.bind(w);
  w.requestAnimationFrame = (cb) => { w.__a.raf++; return raf(cb); };
  for (const k of ['AudioContext', 'webkitAudioContext']) {
    const C = w[k];
    if (C) w[k] = new Proxy(C, { construct(t, a) { w.__a.audioCtx++; const i = Reflect.construct(t, a); w.__ctxs.push(i); return i; } });
  }
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { w.__a.mediaPlay++; if (!w.__media.includes(this)) w.__media.push(this); return play.apply(this, arguments); };
  for (const m of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
    const o = Storage.prototype[m];
    Storage.prototype[m] = function () { w.__a.webStorage++; return o.apply(this, arguments); };
  }
  if (w.indexedDB) { const open = IDBFactory.prototype.open; IDBFactory.prototype.open = function () { w.__a.idb++; return open.apply(this, arguments); }; }
  // game_ready у настоящего Bridge виден через его же событие platform_message_sent
  w.__realReady = false;
  const poll = setInterval(() => {
    if (!(w.bridge && w.bridge.isInitialized)) return;
    clearInterval(poll);
    w.bridge.on('platform_message_sent', (m) => { if (m === 'game_ready' || (m && m.message === 'game_ready')) { w.__realReadyCount = (w.__realReadyCount ?? 0) + 1; w.__realReady = true; } });
  }, 1);
  const d = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  if (d) Object.defineProperty(document, 'cookie', { get() { return d.get.call(this); }, set(v) { w.__a.cookie++; d.set.call(this, v); } });
})();`;

// управляемый двойник Bridge: те же события и методы, что использует игра (src/services/playgama/bridgeTypes.ts)
const DOUBLE = `
(() => {
  const subs = {};
  const T = (window.__bt = { messages: [], sets: 0, gets: 0, analytics: 0, shown: [], adWindow: false, setsDuringAd: 0, closed: 0, mode: { rewarded: 'watch', interstitial: 'ok' } });
  const EVENT_NAME = { PAUSE_STATE_CHANGED: 'pause_state_changed', AUDIO_STATE_CHANGED: 'audio_state_changed', VISIBILITY_STATE_CHANGED: 'visibility_state_changed', INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed', REWARDED_STATE_CHANGED: 'rewarded_state_changed' };
  T.emit = (ev, v) => {
    if (ev === 'INTERSTITIAL_STATE_CHANGED' || ev === 'REWARDED_STATE_CHANGED') {
      if (v === 'opened') T.adWindow = true;
      if (v === 'closed' || v === 'failed') { T.adWindow = false; T.closed++; }
    }
    (subs[EVENT_NAME[ev]] ?? []).slice().forEach((cb) => cb(v));
  };
  // показ как у Bridge: loading → opened (pause on, audio off) → [rewarded] → closed (pause off, audio on); режимы: watch, close, late, fail
  T.run = (kind, placement) => {
    const EV = kind === 'rewarded' ? 'REWARDED_STATE_CHANGED' : 'INTERSTITIAL_STATE_CHANGED';
    const mode = T.mode[kind];
    const at = (ms, fn) => setTimeout(fn, ms);
    const hold = () => { T.emit('PAUSE_STATE_CHANGED', true); T.emit('AUDIO_STATE_CHANGED', false); };
    const open = () => { T.emit(EV, 'opened'); hold(); };
    const close = () => { T.emit(EV, 'closed'); T.emit('PAUSE_STATE_CHANGED', false); T.emit('AUDIO_STATE_CHANGED', true); };
    at(0, () => T.emit(EV, 'loading'));
    if (mode === 'fail') return void at(50, () => T.emit(EV, 'failed'));
    at(50, open);
    if (kind === 'rewarded') {
      window.bridge.advertisement.rewardedPlacement = placement;
      if (mode === 'watch') at(900, () => { T.emit(EV, 'rewarded'); close(); });
      else if (mode === 'close') at(900, close);
      else if (mode === 'late') { at(900, close); at(1500, () => { T.emit(EV, 'rewarded'); hold(); }); }
    } else at(900, close);
  };
  window.bridge = {
    initialize: async () => {},
    on: (e, cb) => (subs[e] ??= []).push(cb),
    off: (e, cb) => { subs[e] = (subs[e] ?? []).filter((x) => x !== cb); },
    gameVersion: null,
    EVENT_NAME,
    platform: { language: 'ru-RU', isAudioEnabled: !window.__btMute, isPaused: false, isExternalLinksAllowed: false, sendMessage: async (m, o) => { T.messages.push(m); } },
    storage: {
      get: async (k) => { T.gets++; const key = Array.isArray(k) ? k[0] : k; return [await window.__nodeGet(key)]; },
      set: async (k, v) => { T.sets++; if (T.adWindow) T.setsDuringAd++; await window.__nodeSet(Array.isArray(k) ? k[0] : k, Array.isArray(v) ? v[0] : v); },
    },
    advertisement: { isRewardedSupported: true, rewardedPlacement: null, showRewarded(p) { T.shown.push('rewarded:' + p); T.run('rewarded', p); }, showInterstitial(p) { T.shown.push('interstitial:' + p); T.run('interstitial', p); } },
    analytics: { send() { T.analytics++; } },
  };
})();`;

const SIZES = [[360, 640], [412, 915], [640, 360], [915, 412], [1280, 720], [1920, 1080]];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(browser, origin, { double = false, mute = false, store = new Map() } = {}) {
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const log = { errors: [], warnings: [], foreign: [], pageErrors: [], audio: [] };
  page.on('console', (m) => {
    // Chromium сам печатает «[.WebGL-…]GL Driver Message …» даже на пустой странице WebGL: не считаем.
    // Предупреждения three («THREE.») и все ошибки остаются красными.
    if (m.text().includes('GL Driver Message')) return;
    if (m.type() === 'error') log.errors.push(m.text());
    if (m.type() === 'warning') log.warnings.push(m.text());
  });
  page.on('pageerror', (e) => log.pageErrors.push(String(e)));
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) log.foreign.push(u);
    if (/\.(ogg|mp3)(\?|$)/.test(u)) log.audio.push(u);
  });
  await page.addInitScript(WATCH);
  if (double) {
    await page.exposeFunction('__nodeGet', (k) => store.get(k) ?? null);
    await page.exposeFunction('__nodeSet', (k, v) => void store.set(k, v));
    if (mute) await page.addInitScript('window.__btMute = true;');
    await context.route('**/playgama-bridge.js', (r) => r.fulfill({ contentType: 'text/javascript', body: DOUBLE }));
  }
  await page.goto(`${origin}/index.html`);
  return { context, page, log, store };
}

const readyCount = (page, double) => (double ? page.evaluate(() => window.__bt.messages.filter((m) => m === 'game_ready').length) : 0);
async function waitReady(page) {
  const t0 = Date.now();
  while (Date.now() - t0 < READY_MS) {
    if ((await page.evaluate(() => window.__bt?.messages?.includes('game_ready') ?? false)) || (await page.evaluate(() => window.__realReady === true))) return true;
    await sleep(250);
  }
  return false;
}
const raf = (page) => page.evaluate(() => window.__a.raf);

async function runReal(browser, origin) {
  console.log('\n— Прогон 1: настоящий Bridge (локальный режим)');
  const c = await open(browser, origin);
  const { page, log } = c;
  const ready = await waitReady(page);
  check('старт: game_ready пришёл', ready);
  await sleep(1500);
  check('game_ready ровно один раз', (await page.evaluate(() => window.__realReadyCount ?? 0)) === 1);
  check('ноль console.error на старте', log.errors.length === 0 && log.pageErrors.length === 0, [...log.errors, ...log.pageErrors].join(' | '));
  check('ноль console.warn движка на старте (1.4.6)', log.warnings.length === 0, log.warnings.join(' | '));
  check('ноль запросов за origin', log.foreign.length === 0, log.foreign.join(', '));
  const a = await page.evaluate(() => window.__a);
  check('старт без звука: ни AudioContext, ни play()', a.audioCtx === 0 && a.mediaPlay === 0, JSON.stringify({ ctx: a.audioCtx, play: a.mediaPlay }));
  // Bridge в локальном режиме сам может обращаться к хранилищу — не нарушение, но печатаем
  console.log(`   (справка: обращения к Web Storage / IndexedDB / cookies за сессию с настоящим Bridge: ${a.webStorage} / ${a.idb} / ${a.cookie})`);

  // 6 размеров окна без прокрутки
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await sleep(500);
    const m = await page.evaluate(() => {
      const c = document.getElementById('game').getBoundingClientRect();
      const de = document.documentElement;
      return { sw: de.scrollWidth, sh: de.scrollHeight, iw: innerWidth, ih: innerHeight, cw: Math.round(c.width), ch: Math.round(c.height), y: scrollY, x: scrollX };
    });
    check(`окно ${w}×${h}: без прокрутки, холст на всё окно`, m.sw <= m.iw && m.sh <= m.ih && Math.abs(m.cw - m.iw) <= 1 && Math.abs(m.ch - m.ih) <= 1 && m.x === 0 && m.y === 0, JSON.stringify(m));
  }
  // поворот: без перезагрузки, тот же контекст
  await page.setViewportSize({ width: 640, height: 360 });
  await sleep(300);
  await page.evaluate(() => { window.__marker = 'alive'; });
  await page.setViewportSize({ width: 360, height: 640 });
  await sleep(700);
  check('поворот не перезагружает страницу', (await page.evaluate(() => window.__marker)) === 'alive');
  check('после поворота ни ошибок, ни предупреждений', log.errors.length === 0 && log.warnings.length === 0, [...log.errors, ...log.warnings].join(' | '));
  await c.context.close();
}

async function runDouble(browser, origin) {
  console.log('\n— Прогон 2: двойник Bridge (события платформы)');
  const store = new Map();
  const c = await open(browser, origin, { double: true, store });
  const { page, log } = c;
  const ready = await waitReady(page);
  check('game_ready пришёл', ready);
  await sleep(1500);
  check('game_ready ровно один раз', (await readyCount(page, true)) === 1);
  check('ноль console.error / console.warn', log.errors.length + log.warnings.length + log.pageErrors.length === 0, [...log.errors, ...log.warnings, ...log.pageErrors].join(' | '));
  const gets = await page.evaluate(() => window.__bt.gets);
  check('сейв читается один раз до игры', gets === 1, `storage.get: ${gets}`);
  const emit = (ev, v) => page.evaluate(([e, x]) => window.__bt.emit(e, x), [ev, v]);
  const frames = async (ms) => {
    const r0 = await raf(page);
    await sleep(ms);
    return (await raf(page)) - r0;
  };

  check('идут кадры', (await frames(1500)) > 0);
  // пауза платформы
  await emit('PAUSE_STATE_CHANGED', true);
  await sleep(300);
  check('пауза платформы: кадров нет', (await frames(800)) === 0);
  await emit('PAUSE_STATE_CHANGED', false);
  await sleep(300);
  check('пауза снята: кадры идут', (await frames(1500)) > 0);
  // свёрнутая вкладка (через порт: событие платформы)
  await emit('VISIBILITY_STATE_CHANGED', 'hidden');
  await sleep(300);
  check('вкладка свёрнута: кадров нет', (await frames(800)) === 0);
  await emit('VISIBILITY_STATE_CHANGED', 'visible');
  await sleep(300);
  check('вкладка видима: кадры идут', (await frames(1500)) > 0);
  // rewarded и interstitial как события платформы; чужая реклама: игра не вызывала показ
  for (const kind of ['INTERSTITIAL_STATE_CHANGED', 'REWARDED_STATE_CHANGED']) {
    const sets0 = await page.evaluate(() => window.__bt.sets);
    await emit(kind, 'loading');
    await emit(kind, 'opened');
    await emit('PAUSE_STATE_CHANGED', true);
    await emit('AUDIO_STATE_CHANGED', false);
    await sleep(300);
    const f = await frames(800);
    const sets1 = await page.evaluate(() => window.__bt.sets);
    const a = await page.evaluate(() => window.__a);
    const name = kind === 'INTERSTITIAL_STATE_CHANGED' ? 'interstitial (чужая реклама)' : 'rewarded (чужая реклама)';
    check(`${name}: 0 кадров, звука нет, ноль storage.set`, f === 0 && sets1 === sets0 && a.mediaPlay === 0, `кадров ${f}, set ${sets1 - sets0}`);
    await emit(kind, 'closed');
    await emit('PAUSE_STATE_CHANGED', false);
    await emit('AUDIO_STATE_CHANGED', true);
    await sleep(500);
    check(`${name}: после закрытия игра идёт сама`, (await frames(1500)) > 0);
  }
  // поздний rewarded: Bridge снова ставит паузу и тишину и не снимает — игра остаётся жива после закрытия окна рекламы
  // (самобудку вызывает AdFlow на своём показе; чужой показ решается состоянием рекламы — проверено выше)
  const a = await page.evaluate(() => window.__a);
  check('нет AudioContext и play() за весь прогон', a.audioCtx === 0 && a.mediaPlay === 0);
  check('ноль Web Storage / IndexedDB / cookies', a.webStorage === 0 && a.idb === 0 && a.cookie === 0, JSON.stringify({ ws: a.webStorage, idb: a.idb, cookie: a.cookie }));
  check('ноль запросов за origin', log.foreign.length === 0, log.foreign.join(', '));
  await c.context.close();

  // перезагрузка посреди сессии не теряет сейв: в хранилище лежит сейв, игра читает его и не затирает
  console.log('\n— Прогон 3: перезагрузка с сохранённым прогрессом');
  const saved = JSON.stringify({ schemaVersion: 1, progress: { levels: { 1: { stars: 3 }, 2: { stars: 2 } }, tutorialDone: true, seenGoals: ['color'] }, collection: { owned: ['wood_1'], pity: 1 }, settings: { muted: false } });
  const store2 = new Map([['save', saved]]);
  for (let i = 0; i < 2; i++) {
    const r = await open(browser, origin, { double: true, store: store2 });
    await waitReady(r.page);
    await sleep(1000);
    const g = await r.page.evaluate(() => window.__bt.gets);
    check(`загрузка ${i + 1}: один storage.get, сейв на месте`, g === 1 && store2.get('save') === saved, `get ${g}`);
    await r.context.close();
  }

  // экраны оболочки (Ф2г): снаружи видны только кадр, обращения к хранилищу и нажатия по координатам опорного экрана
  console.log('\n— Прогон 3б: экраны оболочки (чистый сейв → уровень, сейв с прогрессом → меню)');
  const fingerprint = async (page) => {
    const b64 = (await page.screenshot()).toString('base64');
    return page.evaluate(async (d) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + d;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = 12;
      c.height = 20;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 12, 20);
      return Array.from(g.getImageData(0, 0, 12, 20).data).filter((_, i) => i % 4 !== 3);
    }, b64);
  };
  const diff = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
  const freshStore = new Map();
  const f = await open(browser, origin, { double: true, store: freshStore });
  await f.page.setViewportSize({ width: 360, height: 640 });
  await waitReady(f.page);
  await sleep(2000);
  const game0 = await fingerprint(f.page);
  const game1 = await fingerprint(f.page);
  check('чистый сейв: сразу игра, один storage.get, ни одной записи', (await f.page.evaluate(() => [window.__bt.gets, window.__bt.sets])).join() === '1,0');
  // пауза: кнопка по координате опорного экрана (22, 27); кадр меняется заметно сильнее, чем от качания лампы
  await f.page.mouse.click(22, 27);
  await sleep(900);
  const paused = await fingerprint(f.page);
  check('чистый сейв: нажатие «пауза» открывает панель паузы', diff(game1, paused) > 2 * diff(game0, game1) + 1, `${diff(game1, paused).toFixed(1)} против ${diff(game0, game1).toFixed(1)}`);
  await f.page.mouse.click(180, 252); // «Продолжить»
  await sleep(900);
  const back = await fingerprint(f.page);
  check('«Продолжить» возвращает игру', diff(back, paused) > diff(back, game1));
  check('пауза и возврат ничего не пишут в сейв', (await f.page.evaluate(() => window.__bt.sets)) === 0);
  await f.context.close();

  const savedStore = new Map([['save', JSON.stringify({ schemaVersion: 1, progress: { levels: { 1: { stars: 3 }, 2: { stars: 2 } }, tutorialDone: true, seenGoals: ['color_desc'] }, collection: { owned: ['wood_1'], pity: 1 }, settings: { muted: false } })]]);
  const sv = await open(browser, origin, { double: true, store: savedStore });
  await sv.page.setViewportSize({ width: 360, height: 640 });
  await waitReady(sv.page);
  await sleep(2000);
  const menu = await fingerprint(sv.page);
  check('сейв с прогрессом: стартовый кадр — меню, а не игра', diff(menu, game1) > 2 * diff(game0, game1) + 1, `${diff(menu, game1).toFixed(1)}`);
  await sv.page.mouse.click(180, 492); // «Играть»
  await sleep(2500);
  const lvl = await fingerprint(sv.page);
  check('«Играть» открывает уровень', diff(menu, lvl) > 2 * diff(game0, game1) + 1, `${diff(menu, lvl).toFixed(1)}`);
  // запись допустима только автосейвом баннера цели (seenGoals); прогресс при этом не теряется
  const [gets3, sets3] = await sv.page.evaluate(() => [window.__bt.gets, window.__bt.sets]);
  const after = JSON.parse(savedStore.get('save'));
  check('меню и вход в уровень: один storage.get, сейв не теряет прогресс', gets3 === 1 && sets3 <= 1 && after.progress.levels['1'].stars === 3 && after.progress.levels['2'].stars === 2 && after.collection.owned[0] === 'wood_1', `get ${gets3}, set ${sets3}`);
  const a3 = await sv.page.evaluate(() => window.__a);
  check('экраны: ноль Web Storage / IndexedDB / cookies', a3.webStorage + a3.idb + a3.cookie === 0);
  check('экраны: ни ошибок, ни предупреждений', sv.log.errors.length + sv.log.warnings.length + sv.log.pageErrors.length === 0, [...sv.log.errors, ...sv.log.warnings, ...sv.log.pageErrors].join(' | '));
  await sv.context.close();

  // платформа выключила звук: старт без звука
  console.log('\n— Прогон 4: платформа выключила звук');
  const m = await open(browser, origin, { double: true, mute: true });
  await waitReady(m.page);
  await sleep(1000);
  const am = await m.page.evaluate(() => window.__a);
  check('звук выключен платформой: ни AudioContext, ни play()', am.audioCtx === 0 && am.mediaPlay === 0);
  await m.page.mouse.click(180, 150);
  await sleep(800);
  const am2 = await m.page.evaluate(() => window.__a);
  check('звук выключен платформой: касание звук не включает', am2.audioCtx === 0 && am2.mediaPlay === 0);
  check('игра при этом идёт', (await frames2(m.page)) > 0);
  await m.context.close();
}
// ---------- Ф2д: звук, реклама, три кнопки ----------
// Нажатия — по координатам опорного экрана своей раскладки (окно равно опорному: масштаб 1, без вырезов).
const LAYOUTS = {
  portrait: { size: [360, 640], hint: [64, 596], reshake: [176, 596], primary: [292, 596], pause: [22, 27], sound: [332, 28], neutral: [180, 150] },
  landscape: { size: [712, 360], hint: [415, 327], reshake: [527, 327], primary: [643, 327], pause: [22, 27], sound: [690, 28], neutral: [180, 150] },
};
const SHAKE_WAIT_MS = 14000;

async function pixels(page, clip) {
  const b64 = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (d) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + d;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 8;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, 16, 8);
    return Array.from(g.getImageData(0, 0, 16, 8).data).filter((_, i) => i % 4 !== 3);
  }, b64);
}
const meanDiff = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
const slotClip = ([x, y], w = 104, h = 44) => ({ x: x - w / 2, y: y - h / 2, width: w, height: h });

const audioState = (page) =>
  page.evaluate(() => ({
    ctx: window.__ctxs.map((c) => c.state),
    media: window.__media.map((m) => ({ paused: m.paused, loop: m.loop, src: m.currentSrc.split('/').pop() })),
    a: window.__a,
  }));
const playing = (st) => st.ctx.length === 1 && st.ctx[0] === 'running' && st.media.length >= 1 && st.media.every((m) => !m.paused);
const silent = (st) => st.ctx.every((c) => c === 'suspended') && st.media.every((m) => m.paused);

async function runSoundAndAds(browser, origin) {
  for (const [name, L] of Object.entries(LAYOUTS)) {
    console.log(`\n— Прогон 5 (${name}): звук, реклама и три кнопки на двойнике Bridge`);
    const c = await open(browser, origin, { double: true, store: new Map() });
    const { page, log } = c;
    await page.setViewportSize({ width: L.size[0], height: L.size[1] });
    await waitReady(page);
    await sleep(2500);
    const T = (fn, arg) => page.evaluate(fn, arg);
    const click = ([x, y]) => page.mouse.click(x, y);
    const framesIn = async (ms) => {
      const r0 = await raf(page);
      await sleep(ms);
      return (await raf(page)) - r0;
    };

    // старт без звука; файлы грузятся после game_ready парой in_game_loading_*
    let st = await audioState(page);
    check(`${name}: старт без звука — ни AudioContext, ни play() до касания`, st.a.audioCtx === 0 && st.a.mediaPlay === 0);
    const msgs = await T(() => window.__bt.messages);
    const iReady = msgs.indexOf('game_ready');
    const iStart = msgs.indexOf('in_game_loading_started');
    const iStop = msgs.indexOf('in_game_loading_stopped');
    check(`${name}: загрузка звука после game_ready парой in_game_loading_started / stopped`, iReady >= 0 && iStart > iReady && iStop > iStart, msgs.join(','));
    check(`${name}: эффекты загружены до касания (15 файлов), музыка — нет`, log.audio.filter((u) => /sfx|book_|star_|ui_click|rare_drop|shelf_shake/.test(u)).length >= 15 && !log.audio.some((u) => /music_main/.test(u)), `${log.audio.length} запросов`);

    // звук после первого касания
    await click(L.neutral);
    await sleep(1200);
    st = await audioState(page);
    check(`${name}: после первого касания — контекст running и музыка играет петлёй`, playing(st) && st.media.every((m) => m.loop) && /music_main/.test(st.media[0].src), JSON.stringify(st));

    // звук платформы и тишина
    await T(() => window.__bt.emit('AUDIO_STATE_CHANGED', false));
    await sleep(500);
    check(`${name}: звук платформы выключен — тишина`, silent(await audioState(page)));
    await T(() => window.__bt.emit('AUDIO_STATE_CHANGED', true));
    await sleep(700);
    check(`${name}: звук платформы включён — музыка снова играет`, playing(await audioState(page)));
    await T(() => window.__bt.emit('VISIBILITY_STATE_CHANGED', 'hidden'));
    await sleep(500);
    check(`${name}: вкладка скрыта — тишина`, silent(await audioState(page)));
    await T(() => window.__bt.emit('VISIBILITY_STATE_CHANGED', 'visible'));
    await sleep(700);
    check(`${name}: вкладка видна — музыка играет`, playing(await audioState(page)));

    // три кнопки: до встряски награды неактивны
    await click(L.hint);
    await sleep(500);
    check(`${name}: до встряски кнопка подсказки не вызывает рекламу`, (await T(() => window.__bt.shown)).length === 0);

    const before = { hint: await pixels(page, slotClip(L.hint)), reshake: await pixels(page, slotClip(L.reshake)) };
    await click(L.primary);
    await sleep(SHAKE_WAIT_MS);
    const afterShake = { hint: await pixels(page, slotClip(L.hint)), reshake: await pixels(page, slotClip(L.reshake)) };
    check(`${name}: после встряски кнопки наград активны (кадр слотов изменился)`, meanDiff(before.hint, afterShake.hint) > 3 && meanDiff(before.reshake, afterShake.reshake) > 3, `${meanDiff(before.hint, afterShake.hint).toFixed(1)} / ${meanDiff(before.reshake, afterShake.reshake).toFixed(1)}`);

    // подсказка: награда, пока окно открыто — пауза, тишина, ни одной записи
    const tapAd = async (slot, mode) => {
      await T((m) => (window.__bt.mode.rewarded = m), mode);
      const n0 = await T(() => window.__bt.closed);
      await click(slot);
      return n0;
    };
    let n0 = await tapAd(L.hint, 'watch');
    await sleep(300);
    const shown1 = await T(() => window.__bt.shown);
    const mid = await audioState(page);
    const fMid = await framesIn(300);
    check(`${name}: «подсказка» запрашивает rewarded с placement hint`, shown1.join() === 'rewarded:hint', shown1.join());
    check(`${name}: под открытой рекламой — 0 кадров, тишина, ноль записей в storage`, fMid === 0 && silent(mid) && (await T(() => window.__bt.setsDuringAd)) === 0, `кадров ${fMid}`);
    await page.waitForFunction((n) => window.__bt.closed > n, n0);
    // гашение тапов 300 мс после рекламы
    await click(L.reshake);
    await sleep(150);
    check(`${name}: тап сразу после рекламы гасится (300 мс)`, (await T(() => window.__bt.shown)).length === 1);
    await sleep(2000);
    const afterHint = { hint: await pixels(page, slotClip(L.hint)), reshake: await pixels(page, slotClip(L.reshake)) };
    check(`${name}: награда за просмотр выдана — кнопка подсказки исчезла, соседи на месте`, meanDiff(afterShake.hint, afterHint.hint) > 3 && meanDiff(afterShake.reshake, afterHint.reshake) < 3, `${meanDiff(afterShake.hint, afterHint.hint).toFixed(1)} / ${meanDiff(afterShake.reshake, afterHint.reshake).toFixed(1)}`);
    check(`${name}: после рекламы игра идёт сама и музыка играет`, (await framesIn(1000)) > 0 && playing(await audioState(page)));

    // отказ (failed) и закрытие без награды: ничего не выдают, кнопка на месте, игра идёт
    for (const mode of ['fail', 'close']) {
      n0 = await tapAd(L.reshake, mode);
      await sleep(600);
      await page.waitForFunction((n) => window.__bt.closed > n, n0);
      await sleep(mode === 'close' ? 3600 : 800); // закрытие без награды ждёт окно lateRewardMs
      const px = await pixels(page, slotClip(L.reshake));
      check(`${name}: «ещё встряска», ${mode === 'fail' ? 'отказ' : 'закрытие без награды'}: награды нет, кнопка на месте`, meanDiff(afterHint.reshake, px) < 3, meanDiff(afterHint.reshake, px).toFixed(1));
      check(`${name}: после ${mode === 'fail' ? 'отказа' : 'закрытия без награды'} игра идёт`, (await framesIn(1000)) > 0 && playing(await audioState(page)));
      await sleep(400);
    }
    check(`${name}: все показы — rewarded с нужным placement`, (await T(() => window.__bt.shown)).join() === 'rewarded:hint,rewarded:reshake,rewarded:reshake');

    // поздний rewarded: после closed, в окне lateRewardMs; Bridge снова ставит паузу и тишину — игра просыпается сама
    n0 = await tapAd(L.reshake, 'late');
    await page.waitForFunction((n) => window.__bt.closed > n, n0);
    await sleep(4500);
    const px = await pixels(page, slotClip(L.reshake));
    check(`${name}: поздний rewarded в окне засчитан — кнопка «ещё встряска» исчезла`, meanDiff(afterHint.reshake, px) > 3, meanDiff(afterHint.reshake, px).toFixed(1));
    check(`${name}: после позднего rewarded игра и звук живы без вмешательства`, (await framesIn(1000)) > 0 && playing(await audioState(page)));

    // выход из паузы в меню — interstitial ad_pause_menu
    await sleep(14000); // новая встряска после «ещё встряски» оседает
    await click(L.pause);
    await sleep(900);
    const pd = LAYOUTS[name] === L && name === 'portrait' ? { menu: [180, 356], yes: [180, 336] } : null;
    if (pd) {
      await click(pd.menu);
      await sleep(900);
      await click(pd.yes);
      await sleep(2800);
      const shown = await T(() => window.__bt.shown);
      check(`${name}: «В меню» из паузы показывает interstitial ad_pause_menu`, shown.at(-1) === 'interstitial:ad_pause_menu', shown.join());
      check(`${name}: после interstitial игра идёт сама`, (await framesIn(1000)) > 0);
    }

    const a = await T(() => window.__a);
    check(`${name}: ноль записей в storage под открытым окном рекламы`, (await T(() => window.__bt.setsDuringAd)) === 0);
    check(`${name}: ноль Web Storage / IndexedDB / cookies`, a.webStorage + a.idb + a.cookie === 0);
    check(`${name}: ноль запросов за origin`, log.foreign.length === 0, log.foreign.join(', '));
    check(`${name}: ни console.error, ни console.warn`, log.errors.length + log.warnings.length + log.pageErrors.length === 0, [...log.errors, ...log.warnings, ...log.pageErrors].join(' | '));
    await c.context.close();
  }

  // mute игрока переживает перезагрузку
  console.log('\n— Прогон 6: mute игрока переживает перезагрузку');
  const L = LAYOUTS.portrait;
  const store = new Map();
  const m1 = await open(browser, origin, { double: true, store });
  await m1.page.setViewportSize({ width: L.size[0], height: L.size[1] });
  await waitReady(m1.page);
  await sleep(2000);
  await m1.page.mouse.click(...L.sound); // первое касание = кнопка звука: выключить
  await sleep(1500);
  const saved = store.get('save') ? JSON.parse(store.get('save')) : null;
  check('mute: кнопка звука записывает настройку в сейв', saved?.settings?.muted === true, JSON.stringify(saved?.settings));
  check('mute: после нажатия тишина', silent(await audioState(m1.page)));
  await m1.context.close();
  const m2 = await open(browser, origin, { double: true, store });
  await m2.page.setViewportSize({ width: L.size[0], height: L.size[1] });
  await waitReady(m2.page);
  await sleep(2000);
  await m2.page.mouse.click(...L.neutral);
  await sleep(1200);
  const am = await m2.page.evaluate(() => window.__a);
  check('mute: после перезагрузки касание звук не включает', am.audioCtx === 0 && am.mediaPlay === 0, JSON.stringify(am));
  await m2.page.mouse.click(...L.sound); // включить
  await sleep(1500);
  check('mute: кнопка звука снова включает музыку', playing(await audioState(m2.page)));
  check('mute: ни console.error, ни console.warn', m2.log.errors.length + m2.log.warnings.length + m2.log.pageErrors.length === 0, [...m2.log.errors, ...m2.log.warnings, ...m2.log.pageErrors].join(' | '));
  await m2.context.close();
}

async function frames2(page) {
  const r0 = await raf(page);
  await sleep(1500);
  return (await raf(page)) - r0;
}

// ---------- Ф2з: пороги стенда света лежат в config.json и не дублируются константами в tools/shots.mjs ----------
function checkShotsThresholds() {
  console.log('\n— Пороги стенда света (config.json → release.shots)');
  const sh = JSON.parse(readFileSync(join(root, 'config.json'), 'utf8')).release?.shots;
  const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  check('config.json: release.shots.burn_level — число 1…255', num(sh?.burn_level, 1, 255), JSON.stringify(sh?.burn_level));
  check('config.json: release.shots.burn_max — число 0…1', num(sh?.burn_max, 0, 1), JSON.stringify(sh?.burn_max));
  check('config.json: release.shots.haze_level — целое 1…255', Number.isInteger(sh?.haze_level) && num(sh?.haze_level, 1, 255), JSON.stringify(sh?.haze_level));
  check('config.json: release.shots.haze_max — число 0…1', num(sh?.haze_max, 0, 1), JSON.stringify(sh?.haze_max));
  check('config.json: release.shots.contrast_min — число ≥ 1', num(sh?.contrast_min, 1, Infinity), JSON.stringify(sh?.contrast_min));
  check('config.json: release.shots.diff_level — целое 1…255', Number.isInteger(sh?.diff_level) && num(sh?.diff_level, 1, 255), JSON.stringify(sh?.diff_level));
  const src = readFileSync(join(root, 'tools/shots.mjs'), 'utf8');
  check('tools/shots.mjs читает release.shots из config.json', /release\.shots/.test(src) && /config\.json/.test(src));
  const dup = [/\bBURN\s*=\s*\d/, /burn_max\s*[:=]\s*[\d.]/, /contrast_min\s*[:=]\s*[\d.]/, /DIFF_LEVEL\s*=\s*Number\(val\('--level',\s*'?\d/, /diff_level\s*[:=]\s*\d/, /burn_level\s*[:=]\s*\d/, /\bHI\s*=\s*\d/, /haze_max\s*[:=]\s*[\d.]/, /haze_level\s*[:=]\s*\d/].filter((re) => re.test(src));
  check('tools/shots.mjs: порогов константами нет', dup.length === 0, dup.map(String).join(' '));
}

const { srv, origin } = await serve();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  console.log(`audit:release — ${dist}`);
  checkShotsThresholds();
  await runReal(browser, origin);
  await runDouble(browser, origin);
  await runSoundAndAds(browser, origin);
} finally {
  await browser.close();
  srv.close();
}
const bad = results.filter((r) => !r.ok);
console.log(`\naudit:release — проверок ${results.length}, красных ${bad.length}`);
process.exit(bad.length ? 1 : 0);
