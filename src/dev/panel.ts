// Панель замеров ?fps=1 — только dev-сервер и build:measure (в обычный dist/ не попадает).
import type { Game } from '../app/game';
import type { Play } from '../app/play';
import { config } from '../data/config';
import { style, THEME_IDS, type ThemeId } from '../data/style';
import { getLang, setLang } from '../i18n/strings';
import { QUALITY, type ProfileName } from '../scene/quality';
import { measureLevel, type HeapReport } from './measure';
import { makeDevSet } from './devSet';

const pct = (a: number[], q: number): number => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};
const mean = (a: number[]): number => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/** Счётчик настоящих вызовов GL (BatchedMesh без multi_draw делает их по числу экземпляров). */
export function installGlCounter(): { read: () => { draws: number; reset: () => void } } {
  const state = { draws: 0 };
  const proto = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) {
    const orig = proto[name];
    if (!orig) continue;
    proto[name] = function (this: unknown, ...a: unknown[]) {
      state.draws++;
      return orig.apply(this, a);
    };
  }
  return { read: () => ({ draws: state.draws, reset: () => (state.draws = 0) }) };
}

export interface PanelOpts {
  setDevSide: (v: number) => void;
  initialLevel: number;
  /** партия Ф2в: уровни, встряска и «Заново» идут через неё */
  play?: Play;
}

export class Panel {
  private readonly root = document.createElement('div');
  private readonly out = document.createElement('pre');
  private readonly log = document.createElement('pre');
  private frames: number[] = [];
  private stepMs: number[] = [];
  private elapsed = 0;
  private level: number;
  private seedCounter = 1;
  private takeMode = false;
  private reports: HeapReport[] = [];
  private drawsPerFrame = 0;
  private gl = installGlCounter();
  private glLast = 0;
  private lastMeasure: Record<string, number> = {};
  private theme: ThemeId = 'wood';

  constructor(private readonly game: Game, private readonly o: PanelOpts) {
    this.level = o.initialLevel;
    const r = this.root;
    r.style.cssText = 'position:fixed;left:0;top:0;z-index:50;max-width:min(100vw,330px);max-height:100dvh;overflow:auto;font:11px/1.25 ui-monospace,Menlo,monospace;color:#dfe;background:rgba(0,0,0,.72);padding:6px;box-sizing:border-box;-webkit-user-select:none;user-select:none;touch-action:manipulation';
    this.out.style.cssText = 'margin:0 0 4px;white-space:pre-wrap';
    this.log.style.cssText = 'margin:4px 0 0;white-space:pre-wrap;color:#fd8';
    const head = document.createElement('button');
    head.style.cssText = 'font:inherit;margin:0 0 3px;padding:3px 6px;background:#345;color:#fff;border:1px solid #567;border-radius:3px';
    const body = document.createElement('div');
    body.append(this.controls(), this.log);
    const toggle = (open: boolean): void => {
      body.style.display = open ? 'block' : 'none';
      head.textContent = open ? '▼ замеры (свернуть)' : '▶ замеры';
    };
    head.onclick = () => toggle(body.style.display === 'none');
    toggle(innerWidth > 700 && innerHeight > 500);
    r.append(head, this.out, body);
    document.body.append(r);
    game.hooks.onFrame = (_dt, ms) => this.onFrame(ms);
    game.hooks.onProfile = () => this.updateOut();
    game.canvas0.addEventListener('pointerdown', (e) => this.onPointer(e));
    setInterval(() => this.updateOut(), 500);
  }

  private btn(label: string, fn: () => void | Promise<void>): HTMLButtonElement {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'font:inherit;margin:1px;padding:4px 6px;background:#234;color:#fff;border:1px solid #567;border-radius:3px;min-height:28px';
    b.addEventListener('click', () => void Promise.resolve(fn()).catch((e) => this.say('ОШИБКА: ' + (e as Error).message)));
    return b;
  }

  private select(label: string, values: string[], cur: string, fn: (v: string) => void): HTMLElement {
    const l = document.createElement('label');
    l.textContent = label + ' ';
    const s = document.createElement('select');
    s.style.cssText = 'font:inherit;margin:1px';
    for (const v of values) s.add(new Option(v, v, false, v === cur));
    s.addEventListener('change', () => fn(s.value));
    l.append(s);
    return l;
  }

  private say(s: string): void {
    this.log.textContent = s + '\n' + this.log.textContent!.split('\n').slice(0, 14).join('\n');
  }

  private controls(): HTMLElement {
    const g = this.game;
    const c = document.createElement('div');
    const levels = config.levels.map((l) => String(l.id));
    c.append(
      this.select('ур.', levels, String(this.level), (v) => this.setLevel(Number(v))),
      this.select('тема', THEME_IDS, this.theme, (v) => ((this.theme = v as ThemeId), void g.setTheme(this.theme))),
      this.select('профиль', ['full', 'lite', 'off'], 'full', (v) => g.setProfile(v as ProfileName, true)),
      this.select('язык', ['en', 'ru'], getLang(), (v) => setLang(v as 'en' | 'ru')),
      document.createElement('br'),
      this.btn('Встряхнуть', () => (this.o.play ? this.o.play.shake() : g.shake(this.seedCounter++))),
      this.btn('Заново', () => this.o.play?.restart()),
      this.btn('Сброс', () => g.resetShelf()),
      this.btn('Снимок', () => (g.takeSnapshot(), this.say(`снимок: ${g.snapshot?.length ?? 0} тел`))),
      this.btn('Восстановить', () => this.say(g.restoreSnapshot() ? 'восстановлено спящими' : 'снимка нет')),
      this.btn('Взять тело: выкл', () => {}),
      this.btn('Потерять контекст', () => this.loseContext()),
      document.createElement('br'),
    );
    const takeBtn = c.children[c.children.length - 3] as HTMLButtonElement;
    takeBtn.onclick = () => {
      this.takeMode = !this.takeMode;
      takeBtn.textContent = 'Взять тело: ' + (this.takeMode ? 'вкл (тап по куче)' : 'выкл');
    };
    const n = document.createElement('input');
    n.type = 'number';
    n.value = '50';
    n.style.cssText = 'width:52px;font:inherit';
    const side = document.createElement('input');
    side.type = 'range';
    side.min = '0';
    side.max = '80';
    side.value = '0';
    side.oninput = () => this.o.setDevSide(Number(side.value));
    c.append(
      this.btn('Измерить N наборов →', () => this.measure(Number(n.value) || 50)),
      n,
      this.btn('Вызовы кадра', () => this.measureCalls()),
      document.createElement('br'),
      'отступы по бокам: ',
      side,
      document.createElement('br'),
      this.btn('Копировать замер', () => this.copy()),
    );
    return c;
  }

  setLevel(n: number): void {
    this.level = n;
    if (this.o.play) {
      void this.o.play.startLevel(n);
      this.say(`уровень ${n}: новая партия`);
      return;
    }
    const set = makeDevSet(this.game.lib, n, this.seedCounter++);
    this.game.setTiers(set.tiers);
    this.game.setItems(set.specs, set.slots);
    this.say(`уровень ${n}: ${set.specs.length} предметов, Σw ${set.sumW}/${config.geometry.fill_max * set.tiers * config.geometry.tier_cap_u}`);
  }

  private async loseContext(): Promise<void> {
    const ext = this.game.stage.gl.getExtension('WEBGL_lose_context');
    if (!ext) return this.say('нет WEBGL_lose_context');
    ext.loseContext();
    this.say('контекст потерян; восстановление через 1,5 с');
    setTimeout(() => ext.restoreContext(), 1500);
  }

  private async measure(n: number): Promise<void> {
    this.say(`измеряю ${n} наборов ур. ${this.level}…`);
    const t0 = performance.now();
    const r = await measureLevel(this.game.lib, this.level, n);
    this.reports = this.reports.filter((x) => x.level !== r.level).concat(r);
    this.say(
      `ур.${r.level}×${r.sets} (${((performance.now() - t0) / 1000).toFixed(1)} с): выше края ${r.aboveRimPct.toFixed(1)}%, центр выше ${r.centerAboveRimPct.toFixed(1)}%, перелив max ${r.overflowMaxPx.toFixed(0)} px, > 59 px ${r.deeper59Pct.toFixed(1)}%, сон med ${r.settleMedianMs.toFixed(0)} / p99 ${r.settleP99Ms.toFixed(0)} мс, freeze ${r.freezeCount}, страховка ${r.insuranceCount}, шаг ${r.stepMsAvg.toFixed(2)}/${r.stepMsP95.toFixed(2)} мс`,
    );
  }

  /** Вызовы и треугольники кадра ур. 15 по частям: основной проход, тень, весь кадр с постом. */
  private measureCalls(): void {
    const st = this.game.stage;
    const r = st.renderer;
    r.info.autoReset = false;
    // без поста: сцена + тень
    r.info.reset();
    this.gl.read().reset();
    st.renderer.shadowMap.needsUpdate = true;
    r.render(st.scene, st.camera);
    const withShadow = { calls: r.info.render.calls, tris: r.info.render.triangles, gl: this.gl.read().draws };
    // без тени
    const prev = r.shadowMap.enabled;
    r.shadowMap.enabled = false;
    r.info.reset();
    this.gl.read().reset();
    r.render(st.scene, st.camera);
    const mainOnly = { calls: r.info.render.calls, tris: r.info.render.triangles, gl: this.gl.read().draws };
    r.shadowMap.enabled = prev;
    // весь кадр как в игре: тень + сцена + пост (свечение, вывод)
    r.info.reset();
    this.gl.read().reset();
    st.renderer.shadowMap.needsUpdate = true;
    st.render();
    const fullFrame = { calls: r.info.render.calls, tris: r.info.render.triangles, gl: this.gl.read().draws };
    r.info.autoReset = true;
    this.lastMeasure = {
      main_calls: mainOnly.calls,
      main_tris: mainOnly.tris,
      main_gl_draws: mainOnly.gl,
      with_shadow_calls: withShadow.calls,
      with_shadow_tris: withShadow.tris,
      with_shadow_gl_draws: withShadow.gl,
      full_frame_calls: fullFrame.calls,
      full_frame_tris: fullFrame.tris,
      full_frame_gl_draws: fullFrame.gl,
      multi_draw: this.game.stage.gl.getExtension('WEBGL_multi_draw') ? 1 : 0,
    };
    this.say(`вызовы: основной ${mainOnly.calls} (GL ${mainOnly.gl}), с тенью ${withShadow.calls} (GL ${withShadow.gl}); треугольники: основной ${mainOnly.tris}, с тенью ${withShadow.tris}; кадр с постом ${fullFrame.calls} (GL ${fullFrame.gl}), ${fullFrame.tris} треуг.; бюджет ${style.render3d.budgets.draw_calls_after_merge} / ${style.render3d.budgets.frame_tris}`);
  }

  private onPointer(e: PointerEvent): void {
    if (!this.takeMode) return;
    const rect = this.game.canvas0.getBoundingClientRect();
    const id = this.game.pickBody(e.clientX - rect.left, e.clientY - rect.top);
    if (id === null) return this.say('луч: тело не найдено');
    this.game.takeBody(id);
    this.say(`взято тело ${id}; соседи оседают…`);
    const t0 = performance.now();
    const iv = setInterval(() => {
      if (this.game.lastTakeSettleMs !== null) {
        this.say(`соседи осели за ${this.game.lastTakeSettleMs.toFixed(0)} мс (реальных ${(performance.now() - t0).toFixed(0)})`);
        clearInterval(iv);
      }
    }, 100);
  }

  // ---------- замер кадров ----------
  private onFrame(ms: number): void {
    this.elapsed += ms;
    if (this.elapsed < QUALITY.warmupMs) return; // прогрев в к/с не входит
    this.frames.push(ms);
    if (this.frames.length > 1800) this.frames.shift();
    if (this.game.phase !== 'shelf') {
      this.stepMs.push(this.game.tray.stats.stepMs);
      if (this.stepMs.length > 4000) this.stepMs.shift();
    }
  }

  stats(): Record<string, unknown> {
    const g = this.game;
    const f = this.frames;
    const fps = f.map((x) => 1000 / x);
    const info = g.stage.renderer.info;
    return {
      fps_avg: f.length ? +(1000 / mean(f)).toFixed(1) : 0,
      fps_p10: +pct(fps, 0.1).toFixed(1),
      frame_ms_p50: +pct(f, 0.5).toFixed(1),
      frame_ms_p95: +pct(f, 0.95).toFixed(1),
      frame_ms_p99: +pct(f, 0.99).toFixed(1),
      frame_ms_max: +Math.max(0, ...f).toFixed(1),
      frames_over_50ms: f.filter((x) => x > 50).length,
      frames_measured: f.length,
      warmup_ms: QUALITY.warmupMs,
      info_calls: info.render.calls,
      info_tris: info.render.triangles,
      info_geometries: info.memory.geometries,
      info_textures: info.memory.textures,
      rapier_step_ms_avg: +mean(this.stepMs).toFixed(3),
      rapier_step_ms_p95: +pct(this.stepMs, 0.95).toFixed(3),
      bodies: g.tray.bodies.size,
      sleeping: g.tray.sleepingCount(),
      insurance: g.tray.stats.insuranceCount,
      freeze: g.tray.stats.freezeCount,
      fall_self: g.fall?.stats.self ?? 0,
      fall_insured_b: g.fall?.stats.insured ?? 0,
      fall_max_dynamic: g.fall?.stats.maxDynamic ?? 0,
      fall_mode: g.fallMode.current ?? '—',
      profile: g.stage.profileName,
      dpr: g.stage.dpr,
      layout: g.layout.orientation,
      window: `${innerWidth}x${innerHeight}`,
      level: this.level,
      theme: this.theme,
    };
  }

  private updateOut(): void {
    const s = this.stats();
    this.out.textContent =
      `к/с ${s['fps_avg']} (p10 ${s['fps_p10']})  кадр p50 ${s['frame_ms_p50']} p95 ${s['frame_ms_p95']} p99 ${s['frame_ms_p99']} max ${s['frame_ms_max']} мс  >50: ${s['frames_over_50ms']}\n` +
      `вызовы ${s['info_calls']}  треуг. ${s['info_tris']}  геом ${s['info_geometries']}  текст ${s['info_textures']}\n` +
      `Rapier ${s['rapier_step_ms_avg']}/${s['rapier_step_ms_p95']} мс  тела ${s['bodies']} спят ${s['sleeping']}  страх ${s['insurance']} заморозка ${s['freeze']}\n` +
      `падение: сами ${s['fall_self']} / страховкой B ${s['fall_insured_b']}  не спящих max ${s['fall_max_dynamic']}  режим ${s['fall_mode']}\n` +
      `профиль ${s['profile']}  DPR ${s['dpr']}  ${s['layout']}  окно ${s['window']}  ${this.frames.length ? '' : '(прогрев…)'}`;
    void this.glLast;
    void this.drawsPerFrame;
    const ms = this.matchStats();
    if (ms.length) this.out.textContent += '\n' + ms.map((r) => `ур.${r['level']}: ${r['runs']} прогон., ★≥1 ${r['share_1']}% ★≥2 ${r['share_2']}% ★3 ${r['share_3']}%, время ${r['last_s']} с, переносов ${r['moves']}`).join('\n');
  }

  /** Замеры партии: время от первого касания до «Готово», число переносов, доля ★ накопительно по уровням. */
  private matchStats(): Record<string, number>[] {
    const p = this.o.play;
    if (!p) return [];
    return Object.entries(p.stats).map(([lv, st]) => {
      const share = (n: number): number => Math.round((100 * st.stars.filter((x) => x >= n).length) / st.stars.length);
      return { level: Number(lv), runs: st.runs, share_1: share(1), share_2: share(2), share_3: share(3), last_s: +(st.lastMs / 1000).toFixed(1), moves: st.lastMoves };
    });
  }

  private async copy(): Promise<void> {
    const payload = {
      stamp: new Date().toISOString(),
      note: 'Замер Ф2а «Рендер». Ильяс шлёт штабу.',
      ua: navigator.userAgent,
      gpu: this.gpuName(),
      stats: this.stats(),
      match_stats: this.matchStats(),
      draw_measure: this.lastMeasure,
      heap_reports: this.reports,
      auto_downgrades: this.game.governor.log,
      context_lost_count: this.game.contextLostCount,
      quality: QUALITY,
    };
    const text = JSON.stringify(payload, null, 1);
    try {
      await navigator.clipboard.writeText(text);
      this.say('JSON скопирован в буфер');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      this.say('JSON скопирован (запасной путь)');
    }
  }

  private gpuName(): string {
    const gl = this.game.stage.gl;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  }
}
