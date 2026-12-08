import { trayScreenRect } from '../data/trayScreen';
import { Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, type Material, type MeshStandardMaterial, CanvasTexture, LinearFilter, SRGBColorSpace } from 'three';
import { style } from '../data/style';
import type { GameLayout, LayoutData, Rect } from '../layout/layout';
import { gameRects, resultRects } from '../layout/hud';
import type { Rect as LRect } from '../layout/layout';
import { DEPTH, PX } from './coords';
import type { Stage } from './stage';
import { placeExample, spineModel, type ExampleLook, type Spine } from '../layout/goalExample';

export type GoalId = 'color' | 'height' | 'cozy';

export interface HudGoal {
  id: GoalId;
  /** 0..1 */
  score: number;
  /** пороги звёзд по цели (доли) */
  notches: number[];
  /** подсветка («не хватает здесь») */
  highlight: boolean;
  /** пример цели на чипе — мини-корешки в один ряд (spec «Цель словами и примером») */
  example: Spine[];
}

export interface ResultView {
  /** звёзд получено */
  stars: number;
  /** сколько звёзд уже показано (по очереди) и время с появления последней, мс */
  shown: number;
  sinceLastMs: number;
  goals: HudGoal[];
  /** поверх панели «Крупно» (R-33): текст панели не рисуется */
  covered: boolean;
}

export interface RewardBtn {
  lines: [string, string];
  active: boolean;
}

export interface HudState {
  goals: HudGoal[];
  primary: 'shake' | 'done';
  primaryActive: boolean;
  primaryPulse: boolean;
  /** кнопки наград (R-17): строки подписи (слово «Реклама» и действие) или null — награда взята или недоступна, место пустое */
  rewards: { hint: RewardBtn | null; reshake: RewardBtn | null };
  banner: string | null;
  /** звук игрока выключен: на кнопке icon_mute */
  muted: boolean;
  labels: { shake: string; done: string };
  result: ResultView | null;
  resultLabels: { next: string; again: string };
}

const U_FACE = DEPTH.ui_face;
const OV = style.render3d.ui.overlay;
const STEPS = style.render3d.ui.steps; // R-34: ступени глубины из данных
const INK = style.ui.ink as string;
const ACCENT = style.ui.accent as string;
const STAR = style.ui.star as string;
const STAR_EMPTY = style.ui.star_empty as string;
const SURFACE_DIM = style.ui.surface_dim as string;
const DISABLED_ALPHA = style.ui.disabled_alpha as number;
const BTN_LABEL = style.geometry.layouts.buttons.label;
const GC = style.geometry.layouts.goal_chip;
/** R-49 (v26): чип с примером — шкала правее (bar_x_px 56), пример мини-корешками слева */
const GC26 = style.geometry.layouts.goal_chip_v26;
const GX = style.ui.hud_v26.goal_example;
const NB = style.geometry.layouts.near_banner;
/** цвет плашки «Почти!»: near_banner.color с прозрачностью near_banner.alpha */
const NB_FILL = (() => {
  const n = parseInt(NB.color.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${NB.alpha})`;
})();
const MUI = style.motion.ui;
const FONT = style.ui.font.sizes;
/** масштаб «Встряхнуть»: 1 + amp·(1 + sin(t / rad)) — до 1 + 2·amp */
const pulseK = (timeMs: number): number => 1 + MUI.primary_pulse_amp * (1 + Math.sin(timeMs / MUI.primary_pulse_rad_ms));

interface Piece {
  group: Group;
  rect: () => Rect;
  depth: number;
  visible: () => boolean;
  scale?: () => number;
}

/** Вид мини-корешков примера цели: размер корешка — по каталогу моделей (u → px), промежуток — ui.hud_v26.goal_example. */
export function exampleLook(lib: Stage['lib'], k: number): ExampleLook {
  const ppu = style.geometry.px_per_u;
  return {
    k,
    gap_px: GX.gap_px,
    size: (s) => {
      const e = lib.entry(spineModel(s));
      return [e.thickness_u! * ppu, e.height_u! * ppu];
    },
  };
}

/** Интерфейс партии: таблички и иконки — модели, текст — один холст на экран (один вызов отрисовки). */
export class Hud {
  readonly group = new Group();
  private readonly pieces: Piece[] = [];
  private readonly textCanvas = document.createElement('canvas');
  private readonly textTex: CanvasTexture;
  private readonly textMesh: Mesh;
  private readonly resText: { canvas: HTMLCanvasElement; tex: CanvasTexture; mesh: Mesh };
  private readonly dim: Mesh;
  private state!: HudState;
  private layout!: GameLayout;
  private rects!: ReturnType<typeof gameRects>;
  private res!: ReturnType<typeof resultRects>;
  /** ширина слова строки 1 в логических px при zoneScale = 1 (замер холстом) */
  private readonly wordW = { hint: 0, reshake: 0 };
  private readonly measureCtx = document.createElement('canvas').getContext('2d')!;
  private lastKey = '';
  /** мини-корешки примеров цели: пул групп по модели */
  private readonly spinePool = new Map<string, { group: Group; used: boolean }[]>();
  private lastResKey = '';
  private timeMs = 0;

  constructor(private readonly stage: Stage, private readonly data: LayoutData) {
    const lib = stage.lib;
    const clone = (g: Group, alpha: number): Group => {
      g.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        const c = (m.material as MeshStandardMaterial).clone();
        c.transparent = true;
        c.opacity = alpha;
        m.material = c;
      });
      return g;
    };
    const chipClone = (g: Group, model: string): Group => {
      g.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        const c = (m.material as MeshStandardMaterial).clone();
        c.envMapIntensity = style.render3d.models.env_intensity[model] ?? 1;
        m.material = c;
      });
      return g;
    };
    const noShadow = (g: Group): Group => {
      g.traverse((o) => ((o as Mesh).isMesh && ((o as Mesh).castShadow = true, (o as Mesh).receiveShadow = true)));
      return g;
    };
    const add = (name: string, rect: Piece['rect'], depth: number, visible: Piece['visible'], opts: { alpha?: number; chip?: boolean; scale?: Piece['scale'] } = {}): Piece => {
      let g = noShadow(lib.instance(name));
      if (opts.chip) g = chipClone(g, name);
      if (opts.alpha !== undefined) g = clone(g, opts.alpha);
      g.matrixAutoUpdate = false;
      this.group.add(g);
      const p: Piece = { group: g, rect, depth, visible, scale: opts.scale };
      this.pieces.push(p);
      return p;
    };
    const gameOn = (): boolean => !this.state.result;
    const pulse = (): number => (this.state.primaryPulse ? pulseK(this.timeMs) : 1);

    // игра: пауза и звук (заглушки до Ф2г), кнопка рекламы, главная кнопка
    add('ui_round_surface', () => this.rects.pause, U_FACE, gameOn);
    add('icon_pause', () => this.rects.pause, U_FACE + STEPS.icon_thick_u, gameOn);
    add('ui_round_surface', () => this.rects.sound, U_FACE, gameOn);
    add('icon_sound', () => this.rects.sound, U_FACE + STEPS.icon_thick_u, () => gameOn() && !this.state.muted);
    add('icon_mute', () => this.rects.sound, U_FACE + STEPS.icon_thick_u, () => gameOn() && this.state.muted);
    for (let i = 0; i < 2; i++) {
      const on = (): boolean => gameOn() && i < this.state.goals.length;
      add('ui_chip_plaque', () => this.rects.chips[i] ?? this.rects.chips[0]!, U_FACE, on, { chip: true });
      // иконки цели на чипе нет (ui.hud_v26.goal_example.icon_hidden): вместо неё пример мини-корешками — placeExamples()
    }
    const M = style.geometry.layouts.buttons.models;
    for (const which of ['hint', 'reshake'] as const) {
      const rect = (): LRect => (which === 'hint' ? this.rects.adHint : this.rects.adReshake);
      const btn = (): RewardBtn | null => this.state.rewards[which];
      add(M.reward, rect, U_FACE, () => gameOn() && !!btn() && btn()!.active);
      add(M.reward, rect, U_FACE, () => gameOn() && !!btn() && !btn()!.active, { alpha: DISABLED_ALPHA });
      add('icon_ad', () => this.rewardIcon(which), U_FACE + STEPS.icon_thick_u, () => gameOn() && !!btn() && btn()!.active);
      add('icon_ad', () => this.rewardIcon(which), U_FACE + STEPS.icon_thick_u, () => gameOn() && !!btn() && !btn()!.active, { alpha: DISABLED_ALPHA });
    }
    const solo = (): boolean => !this.state.rewards.hint && !this.state.rewards.reshake;
    add(M.primary_on, () => this.rects.primary, U_FACE, () => gameOn() && !solo() && this.state.primaryActive, { scale: pulse });
    add(M.primary_off, () => this.rects.primary, U_FACE, () => gameOn() && !solo() && !this.state.primaryActive, { alpha: DISABLED_ALPHA });
    add(M.solo_on, () => this.rects.primarySolo, U_FACE, () => gameOn() && solo() && this.state.primaryActive, { scale: pulse });
    add(M.solo_off, () => this.rects.primarySolo, U_FACE, () => gameOn() && solo() && !this.state.primaryActive, { alpha: DISABLED_ALPHA });

    // результат
    const resOn = (): boolean => !!this.state.result;
    const panelD = OV.panel_depth_u + STEPS.panel_lift_u;
    add('ui_panel_result_portrait', () => this.res.panel, panelD, () => resOn() && this.layout.orientation === 'portrait');
    add('ui_panel_result_landscape', () => this.res.panel, panelD, () => resOn() && this.layout.orientation === 'landscape');
    for (let i = 0; i < 3; i++) {
      add('icon_star', () => this.res.stars[i]!, panelD + STEPS.star_thick_u, () => resOn() && i < this.state.result!.shown, { scale: () => this.starPop(i) });
      add('icon_star_empty', () => this.res.stars[i]!, panelD + STEPS.star_thick_u, () => resOn() && i >= this.state.result!.shown);
    }
    for (let i = 0; i < 2; i++) {
      const on = (): boolean => resOn() && i < this.state.result!.goals.length;
      add('ui_chip_plaque', () => this.res.chips[i] ?? this.res.chips[0]!, panelD + STEPS.content_lift_u, on, { chip: true });
    }
    const land = (): boolean => this.layout.orientation === 'landscape';
    add('ui_button_accent_264', () => this.res.next, panelD + STEPS.content_lift_u, () => resOn() && !land());
    add('ui_button_accent_156', () => this.res.next, panelD + STEPS.content_lift_u, () => resOn() && land());
    add('ui_button_surface_126', () => this.res.again, panelD + STEPS.content_lift_u, () => resOn() && !land());
    add('ui_button_surface_156', () => this.res.again, panelD + STEPS.content_lift_u, () => resOn() && land());

    const mkText = (): { canvas: HTMLCanvasElement; tex: CanvasTexture; mesh: Mesh } => {
      const canvas = document.createElement('canvas');
      const tex = new CanvasTexture(canvas);
      tex.colorSpace = SRGBColorSpace;
      tex.minFilter = LinearFilter;
      tex.generateMipmaps = false;
      const mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = 20;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { canvas, tex, mesh };
    };
    const g = mkText();
    this.textTex = g.tex;
    this.textMesh = g.mesh;
    this.textCanvas = g.canvas;
    this.resText = mkText();
    this.resText.mesh.renderOrder = 40;
    this.dim = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: OV.dim_alpha.pause, depthWrite: false }));
    this.dim.matrixAutoUpdate = false;
    this.dim.renderOrder = 15;
    this.dim.frustumCulled = false;
    this.group.add(this.dim);
    stage.root.add(this.group);
    stage.registerUi(this.group);
  }

  /** Мини-корешки примера на чипах игры (не на результате — он в Ф3о): модели из пула, место — placeExample. */
  private placeExamples(zs: number): void {
    for (const list of this.spinePool.values()) for (const s of list) s.used = false;
    if (!this.state.result) {
      const depth = U_FACE + GX.z_px / style.geometry.px_per_u;
      this.state.goals.forEach((g, i) => {
        const r = this.rects.chips[i];
        if (!r) return;
        for (const p of placeExample([g.example], exampleLook(this.stage.lib, GX.scale_k), r[0] + GX.left_px * zs, r[1] + r[3] / 2 + GX.dy_px * zs, zs)) {
          const grp = this.spine(p.model);
          grp.matrix.copy(this.stage.layerMatrix([p.cx, p.bottom], depth, zs * p.k));
          grp.matrixWorldNeedsUpdate = true;
        }
      });
    }
    for (const list of this.spinePool.values()) for (const s of list) s.group.visible = s.used;
  }
  private spine(model: string): Group {
    let list = this.spinePool.get(model);
    if (!list) this.spinePool.set(model, (list = []));
    let s = list.find((x) => !x.used);
    if (!s) {
      const g = this.stage.lib.instance(model);
      g.matrixAutoUpdate = false;
      g.traverse((o) => ((o as Mesh).isMesh && ((o as Mesh).castShadow = true, (o as Mesh).receiveShadow = true)));
      this.group.add(g);
      s = { group: g, used: false };
      list.push(s);
    }
    s.used = true;
    return s.group;
  }
  /** Значок рекламы 12 px: строка 1 (значок, промежуток, слово) стоит вместе по центру кнопки (geometry.layouts.buttons.label). */
  private rewardIcon(which: 'hint' | 'reshake'): Rect {
    const r = which === 'hint' ? this.rects.adHint : this.rects.adReshake;
    const zs = this.layout.zoneScale;
    const L = BTN_LABEL;
    const total = L.icon_px + L.gap_px + this.wordW[which];
    const x = r[0] + r[2] / 2 - (total * zs) / 2;
    const sz = L.icon_px * zs;
    return [x, r[1] + L.line_y[0]! * zs - sz / 2, sz, sz];
  }
  private starPop(i: number): number {
    const r = this.state.result!;
    if (i !== r.shown - 1) return 1;
    const k = Math.min(1, r.sinceLastMs / style.motion.finale.star_pop_ms);
    return k >= 1 ? 1 : 1 + MUI.star_pop_amp * Math.sin(Math.PI * k) * (1 - k * MUI.star_pop_settle);
  }

  /** Прямоугольники нарисованных элементов (логические px) — для ввода. */
  hitRects(): { pause: Rect; sound: Rect; adHint: Rect; adReshake: Rect; primary: Rect; next: Rect; again: Rect } {
    const solo = !this.state.rewards.hint && !this.state.rewards.reshake;
    return { pause: this.rects.pause, sound: this.rects.sound, adHint: this.rects.adHint, adReshake: this.rects.adReshake, primary: solo ? this.rects.primarySolo : this.rects.primary, next: this.res.next, again: this.res.again };
  }

  update(layout: GameLayout, state: HudState, dtMs: number): void {
    this.layout = layout;
    this.state = state;
    this.timeMs += dtMs;
    this.rects = gameRects(this.data, layout, Math.max(1, state.goals.length));
    this.measureCtx.font = `${BTN_LABEL.weights[0]} ${BTN_LABEL.font.line1}px Rubik, sans-serif`;
    for (const w of ['hint', 'reshake'] as const) this.wordW[w] = state.rewards[w] ? this.measureCtx.measureText(state.rewards[w]!.lines[0]).width : 0;
    this.res = resultRects(this.data, layout, Math.max(1, state.result?.goals.length ?? 1));
    const zs = layout.zoneScale;
    for (const p of this.pieces) {
      const vis = p.visible();
      p.group.visible = vis;
      if (!vis) continue;
      const r = p.rect();
      const s = (p.scale?.() ?? 1) * zs;
      const m = this.stage.layerMatrix([r[0] + r[2] / 2, r[1] + r[3] / 2], p.depth, s);
      p.group.matrix.copy(m);
      p.group.matrixWorldNeedsUpdate = true;
    }
    this.placeExamples(zs);
    this.drawText();
    this.placePlane(this.textMesh, U_FACE + STEPS.icon_thick_u + STEPS.text_lift_u, layout);
    const res = !!state.result;
    this.resText.mesh.visible = res && !state.result!.covered;
    this.dim.visible = res;
    if (res) {
      this.placePlane(this.resText.mesh, OV.panel_depth_u + STEPS.panel_lift_u + STEPS.content_lift_u + STEPS.icon_thick_u + STEPS.text_lift_u, layout);
      const [w, h] = layout.window;
      const f = this.stage.layerMatrix([0, 0], OV.dim_depth_u, 1);
      this.dim.matrix.copy(f).multiply(new Matrix4().makeTranslation((w * PX) / 2, -(h * PX) / 2, 0)).multiply(new Matrix4().makeScale(w * PX * 1.1, h * PX * 1.1, 1));
      this.dim.matrixWorldNeedsUpdate = true;
      this.drawResultText();
    }
  }

  private placePlane(mesh: Mesh, depth: number, l: GameLayout): void {
    const [w, h] = l.window;
    const m = this.stage.layerMatrix([0, 0], depth, 1);
    m.multiply(new Matrix4().makeTranslation((w * PX) / 2, -(h * PX) / 2, 0));
    m.multiply(new Matrix4().makeScale(w * PX, h * PX, 1));
    mesh.matrix.copy(m);
    mesh.matrixWorldNeedsUpdate = true;
  }

  private fit(canvas: HTMLCanvasElement, tex: CanvasTexture, l: GameLayout): CanvasRenderingContext2D {
    const scale = l.k * this.stage.dpr;
    const w = Math.max(2, Math.round(l.window[0] * scale));
    const h = Math.max(2, Math.round(l.window[1] * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      tex.dispose();
    }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, l.window[0], l.window[1]);
    ctx.textBaseline = 'middle';
    return ctx;
  }

  private chipContent(ctx: CanvasRenderingContext2D, r: Rect, g: HudGoal, zs: number, onPanel: boolean): void {
    const x0 = r[0];
    const y0 = r[1];
    const w = r[2];
    const h = r[3];
    ctx.textAlign = 'right';
    ctx.font = `700 ${FONT.chip * zs}px Rubik, sans-serif`;
    ctx.fillStyle = INK;
    ctx.fillText(`${Math.round(g.score * 100)}%`, x0 + w - GC.pct_right_px * zs, y0 + h * GC.pct_y);
    // шкала с тремя засечками-звёздами; на чипе игры с примером — правее (goal_chip_v26), на результате прежняя (Ф3о)
    const barX = onPanel ? GC.bar_x_px : GC26.bar_x_px;
    const bx = x0 + barX * zs;
    const bw = w - barX * zs - GC.bar_right_px * zs;
    const by = y0 + h * GC.bar_y;
    const bh = GC.bar_h_px * zs;
    ctx.fillStyle = onPanel ? STAR_EMPTY : SURFACE_DIM;
    ctx.globalAlpha = GC.track_alpha;
    ctx.beginPath();
    ctx.roundRect(bx, by - bh / 2, bw, bh, bh / 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = g.highlight ? (style.ui.cozy as string) : ACCENT;
    ctx.beginPath();
    ctx.roundRect(bx, by - bh / 2, Math.max(bh, bw * Math.min(1, g.score)), bh, bh / 2);
    ctx.fill();
    for (const n of g.notches) {
      ctx.fillStyle = g.score >= n ? STAR : STAR_EMPTY;
      ctx.beginPath();
      ctx.arc(bx + bw * n, by, GC.mark_r_px * zs, 0, Math.PI * 2);
      ctx.fill();
    }
    if (g.highlight) {
      ctx.strokeStyle = style.ui.cozy as string;
      ctx.lineWidth = GC.highlight_line_px * zs;
      ctx.beginPath();
      ctx.roundRect(x0, y0, w, h, style.ui.radius.chip * zs);
      ctx.stroke();
    }
  }

  private drawText(): void {
    const s = this.state;
    const l = this.layout;
    const pulseStep = s.primaryPulse ? Math.round((1 + Math.sin(this.timeMs / MUI.primary_pulse_rad_ms)) * 3) : 0;
    const key = JSON.stringify([l.window, l.k, l.zoneScale, this.stage.dpr, s.goals.map((g) => [g.id, Math.round(g.score * 100), g.highlight]), s.primary, s.primaryActive, s.labels, s.rewards, s.banner, !!s.result, pulseStep]);
    if (key === this.lastKey) return;
    this.lastKey = key;
    const ctx = this.fit(this.textCanvas, this.textTex, l);
    const zs = l.zoneScale;
    if (!s.result) {
      s.goals.forEach((g, i) => this.chipContent(ctx, this.rects.chips[i]!, g, zs, false));
      const pr = !s.rewards.hint && !s.rewards.reshake ? this.rects.primarySolo : this.rects.primary;
      const pulse = s.primaryPulse ? pulseK(this.timeMs) : 1;
      ctx.textAlign = 'center';
      ctx.font = `700 ${FONT.button * zs * pulse}px Rubik, sans-serif`;
      ctx.fillStyle = s.primaryActive ? (style.ui.on_accent as string) : INK;
      ctx.fillText(s.primary === 'shake' ? s.labels.shake : s.labels.done, pr[0] + pr[2] / 2, pr[1] + pr[3] / 2);
      // кнопки наград: две строки — значок и слово («Реклама») вместе по центру, ниже действие
      for (const which of ['hint', 'reshake'] as const) {
        const b = s.rewards[which];
        if (!b) continue;
        const a = which === 'hint' ? this.rects.adHint : this.rects.adReshake;
        const L = BTN_LABEL;
        const cx = a[0] + a[2] / 2;
        const total = L.icon_px + L.gap_px + this.wordW[which];
        ctx.globalAlpha = b.active ? 1 : DISABLED_ALPHA;
        ctx.fillStyle = INK;
        ctx.textAlign = 'left';
        ctx.font = `${L.weights[0]} ${L.font.line1 * zs}px Rubik, sans-serif`;
        ctx.fillText(b.lines[0], cx - (total * zs) / 2 + (L.icon_px + L.gap_px) * zs, a[1] + L.line_y[0]! * zs);
        ctx.textAlign = 'center';
        ctx.font = `${L.weights[1]} ${L.font.line2 * zs}px Rubik, sans-serif`;
        ctx.fillText(b.lines[1], cx, a[1] + L.line_y[1]! * zs);
        ctx.globalAlpha = 1;
      }
      if (s.banner) {
        const t = trayScreenRect(this.stage.layout!);
        ctx.font = `700 ${FONT.near_banner * zs}px Rubik, sans-serif`;
        const w = ctx.measureText(s.banner).width + NB.pad_x_px * zs;
        ctx.fillStyle = NB_FILL;
        ctx.beginPath();
        ctx.roundRect(t[0] + t[2] / 2 - w / 2, t[1] + NB.top_dy_px * zs, w, NB.h_px * zs, NB.radius_px * zs);
        ctx.fill();
        ctx.fillStyle = INK;
        ctx.textAlign = 'center';
        ctx.fillText(s.banner, t[0] + t[2] / 2, t[1] + NB.text_y_px * zs);
      }
    }
    this.textTex.needsUpdate = true;
  }

  private drawResultText(): void {
    const s = this.state;
    const l = this.layout;
    const r = s.result!;
    const key = JSON.stringify([l.window, l.k, l.zoneScale, this.stage.dpr, r.goals.map((g) => Math.round(g.score * 100)), s.resultLabels]);
    if (key === this.lastResKey) return;
    this.lastResKey = key;
    const ctx = this.fit(this.resText.canvas, this.resText.tex, l);
    const zs = l.zoneScale;
    r.goals.forEach((g, i) => this.chipContent(ctx, this.res.chips[i]!, g, zs, true));
    ctx.textAlign = 'center';
    ctx.font = `700 ${FONT.button * zs}px Rubik, sans-serif`;
    ctx.fillStyle = style.ui.on_accent as string;
    ctx.fillText(s.resultLabels.next, this.res.next[0] + this.res.next[2] / 2, this.res.next[1] + this.res.next[3] / 2);
    ctx.fillStyle = INK;
    ctx.fillText(s.resultLabels.again, this.res.again[0] + this.res.again[2] / 2, this.res.again[1] + this.res.again[3] / 2);
    this.resText.tex.needsUpdate = true;
  }

  dispose(): void {
    this.stage.root.remove(this.group);
  }
}

export type { Material };
