import { style, type ThemeId } from '../data/style';
import { blendLayouts, computeGameLayout, easeInOut, type GameLayout, type LayoutData, type SafeInsets, type SlideData, NO_INSETS } from '../layout/layout';
import { slideLayout } from '../layout/slide';
import { slideContext } from '../data/slideContext';
import { SlideFlow } from './slideFlow';
import { ItemField, type ItemSpec, type ShelfSlot } from '../scene/items';
import { ModelLibrary } from '../scene/models/library';
import { QualityGovernor, type ProfileName } from '../scene/quality';
import { Stage } from '../scene/stage';
import { loadFonts } from '../scene/text/fonts';
import { rayInTray, trayXFromRay } from '../scene/frames';
import { config } from '../data/config';
import { makeTrayWorld } from '../physics/sim';
import { physicsFromData as physicsParams } from '../physics/params';
import { trayShelfLiftU } from '../scene/frames';
import { FallSession, tierGeomFromData } from '../physics/fall';
import type { BodySpec, Pose, TrayWorld } from '../physics/tray';

/** шаг кадра детерминированного режима стенда (мс): 60 к/с, не число игры */
const DET_STEP_MS = 1000 / 60;

/** style.json → geometry.layouts.landscape.slide: длительности и прогрессы переезда ящика. */
export const slideData = (style.geometry.layouts.landscape as unknown as { slide: SlideData }).slide;

export const layoutData = { ref_screen: style.geometry.ref_screen, layouts: { ...style.geometry.layouts, eye_above_shelf_px: style.render3d.camera.eye_above_shelf_px } } as unknown as LayoutData;

export interface Hooks {
  /** каждый кадр до отрисовки; dt — секунды */
  onFrame?: (dt: number, frameMs: number) => void;
  onProfile?: (p: ProfileName) => void;
  /** удар тела о дно/другое тело: позиция в ящике, u (для облачка пыли) */
  onImpact?: (xU: number, yU: number) => void;
  /** первое выпавшее тело встряски */
  onReleased?: () => void;
  /** куча осела после встряски */
  onSettled?: () => void;
}

/** Сборка: сцена, предметы, проба интерфейса, цикл, раскладка с плавным переездом, профили, потеря контекста. */
export class Game {
  stage!: Stage;
  lib!: ModelLibrary;
  items: ItemField | null = null;
  readonly governor = new QualityGovernor('full');
  hooks: Hooks = {};
  /** первый играбельный кадр: сюда вешается game_ready (ровно один раз) */
  onFirstFrame?: () => void;
  insets: SafeInsets = NO_INSETS;
  layout!: GameLayout;
  tiers = 3;
  frameCount = 0;
  lastFrameMs = 16.7;
  running = false;
  /** оверлей паузы: физика стоит, кадр рисуется */
  frozen = false;
  private afterFrame: (() => void)[] = [];
  contextLostCount = 0;
  /** лоток (Rapier); создаётся в init */
  tray!: TrayWorld;
  /** состояние попытки в Ф2а: полка → встряска → куча */
  phase: 'shelf' | 'shaking' | 'heap' = 'shelf';
  snapshot: Pose[] | null = null;
  private slots = new Map<number, ShelfSlot>();
  private specMap = new Map<number, BodySpec>();
  private shakeTiers = new Map<number, number>();
  private removed = new Set<number>();
  /** тела на ярусах (Ф2ж): создаётся при первой встряске и пересоздаётся при смене числа ярусов */
  fall: FallSession | null = null;
  private fallTiers = 0;
  /** переезд ящика в ландшафте (Ф2з): ход, старт, ввод, повороты */
  readonly flow = new SlideFlow({ trigger: config.tray.slide.trigger, delay_ms: config.tray.slide.delay_ms, fall_ms: config.shake.fall_ms }, slideData);
  /** встряска ждёт конца обратного переезда: порядок выпуска и действие в её начале */
  private pendingShake: { seed: number; onBegin?: () => void } | null = null;
  private pair: { work: GameLayout; shake: GameLayout | null } | null = null;
  private laidT = 1;
  /** замер оседания соседей после «Взять тело»: мс, пока идёт — null */
  lastTakeSettleMs: number | null = null;

  private from: GameLayout | null = null;
  private transStart = 0;
  private cssW = 1;
  private cssH = 1;
  private last = 0;
  private raf = 0;
  private readonly postStep: (() => void)[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {}

  get canvas0(): HTMLCanvasElement {
    return this.canvas;
  }

  async init(): Promise<void> {
    const [lib] = await Promise.all([ModelLibrary.load(8), loadFonts()]);
    this.lib = lib;
    this.stage = new Stage({ canvas: this.canvas, lib });
    lib.clampAnisotropy(this.stage.renderer.capabilities.getMaxAnisotropy());
    this.tray = await makeTrayWorld();
    this.stage.setSize(this.cssW, this.cssH);
    this.relayout(true);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLostCount++;
      this.stage.setContextLost(true);
      this.stop();
      this.onContextLost?.();
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      try {
        this.stage.rebuildAfterContextRestore();
        this.stage.setContextLost(false);
        this.start();
        this.onContextRestored?.(true);
      } catch {
        this.onContextRestored?.(false);
      }
    });
  }

  /** выполнить после ближайшего отрисованного кадра (game_ready — на первом играбельном) */
  afterNextFrame(cb: () => void): void {
    this.afterFrame.push(cb);
  }

  onContextLost?: () => void;
  onContextRestored?: (ok: boolean) => void;

  // ---------- размер и раскладка ----------
  setSize(cssW: number, cssH: number): void {
    this.cssW = cssW;
    this.cssH = cssH;
    if (!this.stage) return;
    this.stage.setSize(cssW, cssH);
    this.relayout(false);
  }

  setInsets(i: SafeInsets): void {
    this.insets = i;
    if (this.stage) this.relayout(false);
  }

  /** Раскладка для текущего хода переезда: «встряска» (t = 0) … «работа» (t = 1). Портрет — одна раскладка. */
  private currentLayout(pair: { work: GameLayout; shake: GameLayout | null }): GameLayout {
    const t = this.flow.t;
    return pair.shake && t < 1 ? slideLayout(pair.shake, pair.work, t, slideData.progress, slideContext) : pair.work;
  }

  private relayout(first: boolean): void {
    const work = computeGameLayout(layoutData, this.cssW, this.cssH, this.insets, 'work', slideContext);
    const shake = work.orientation === 'landscape' ? computeGameLayout(layoutData, this.cssW, this.cssH, this.insets, 'shake', slideContext) : null;
    const old = this.pair;
    const oldLayout = this.layout;
    if (first || !oldLayout || !old) {
      this.pair = { work, shake };
      this.layout = this.currentLayout(this.pair);
      this.from = null;
    } else if (work.orientation !== oldLayout.orientation) {
      // поворот: переезд в середине доигрывается мгновенно, затем плавная смена раскладки за geometry.layouts.transition_ms
      const startNow = this.flow.rotate(work.orientation);
      this.from = this.currentLayout(old);
      this.pair = { work, shake };
      this.layout = this.from;
      this.transStart = performance.now();
      if (startNow) this.beginShake();
    } else {
      this.pair = { work, shake };
      this.from = null;
      this.layout = this.currentLayout(this.pair);
    }
    this.laidT = this.flow.t;
    this.stage.setLayout(this.layout, this.tiers);
  }

  setTiers(n: number): void {
    this.tiers = n;
    this.stage.setLayout(this.layout, n);
  }

  // ---------- набор ----------
  setItems(specs: ItemSpec[], slots: Map<number, ShelfSlot>): void {
    this.items?.dispose();
    this.items = new ItemField(this.stage, this.lib, specs);
    this.slots = slots;
    this.specMap = new Map(specs.map((s) => [s.id, { id: s.id, box: s.box, isItem: s.kind === 'item' }]));
    this.shakeTiers = new Map(specs.map((s) => [s.id, slots.get(s.id)?.tier ?? 0]));
    this.pendingShake = null;
    this.resetShelf();
    this.resetSlide();
  }

  specOf(id: number): BodySpec | undefined {
    return this.specMap.get(id);
  }

  /** Игрок бросил предмет в лоток: тело падает сверху над точкой x (u от центра ящика). */
  returnToTray(id: number, xU: number): void {
    const spec = this.specMap.get(id);
    if (!spec) return;
    this.removed.delete(id);
    this.items?.setFree(id, null);
    this.items?.setVisible(id, true);
    this.tray.dropIn(spec, xU);
    this.phase = 'shaking';
  }

  /** Предмет ушёл с полки/из лотка в руку или на ярус: в лотке его тела нет. */
  hideFromTray(id: number): void {
    if (this.tray.bodies.has(id)) {
      this.tray.remove(id);
    }
    this.removed.add(id);
  }

  /** «Сброс»: предметы обратно на полку, лоток пуст. */
  resetShelf(): void {
    this.tray.clear();
    this.removed.clear();
    this.phase = 'shelf';
    this.fall?.tiers.clear();
    if (this.fall) this.fall.active = false;
    this.stage.shelfOffsetU = null;
    for (const [id, slot] of this.slots) {
      this.items?.setShelf(id, slot);
      this.items?.setVisible(id, true);
    }
  }

  /**
   * «Встряхнуть»: в ландшафте сначала ящик едет обратно (reverse_ms), потом встряска; в портрете — сразу.
   * Падение с ярусов — в любой ориентации. onBegin — в начале самой встряски (звук, брызги). Повторные вызовы игнорируются.
   */
  shake(orderSeed: number, onBegin?: () => void): void {
    if (this.phase === 'shaking') return;
    const r = this.flow.requestShake(this.layout.orientation === 'landscape');
    if (r === 'ignored') return;
    this.pendingShake = { seed: orderSeed, onBegin };
    if (r === 'now') this.beginShake();
  }

  private beginShake(): void {
    const p = this.pendingShake;
    if (!p) return;
    this.pendingShake = null;
    this.resetShelf();
    this.snapshot = null; // новая встряска — новая куча, новый снимок
    const items = [...this.specMap.values()].map((b) => {
      const slot = this.slots.get(b.id)!;
      return { ...b, tier: slot.tier, x: slot.x };
    });
    const side: -1 | 1 = Math.random() < 0.5 ? -1 : 1;
    const fall = this.ensureFall();
    this.tray.clear();
    this.tray.seed(p.seed);
    this.tray.beginShake();
    fall.place(items.map((i) => ({ id: i.id, box: i.box, isItem: i.isItem, tier: i.tier, x: i.x, back: this.slots.get(i.id)!.back })));
    fall.begin();
    this.stage.shelfOffsetU = [0, 0, 0];
    this.stage.kickLamp(side);
    this.resetImpacts();
    this.phase = 'shaking';
    p.onBegin?.();
  }

  /** Уровень открыт, «Ещё раз», «Заново»: сразу «работа», переезда нет. */
  private resetSlide(): void {
    this.flow.reset();
    this.syncLayout();
  }

  /** Стенд кадров и dev-панель: встать в точку переезда t ∈ [0, 1] без хода. */
  seekSlide(t: number): void {
    this.flow.machine.seek(t);
    this.syncLayout();
  }

  private syncLayout(): void {
    if (!this.pair || this.from) return;
    this.layout = this.currentLayout(this.pair);
    this.laidT = this.flow.t;
    this.stage.setLayout(this.layout, this.tiers);
  }

  private ensureFall(): FallSession {
    if (this.fall && this.fallTiers === this.tiers) return this.fall;
    this.fall?.dispose();
    const board = this.lib.catalog.get('shelf_board')!.bounds_u!;
    const geom = tierGeomFromData(this.tiers, board, trayShelfLiftU(this.layout, this.tiers));
    this.fallTiers = this.tiers;
    // makeFallSession асинхронна только из-за initRapier(): он уже готов (TrayWorld создан в init)
    this.fall = new FallSession(this.tray, physicsParams().ph, physicsParams().surf, geom);
    return this.fall;
  }

  /** x в u от центра ящика под точкой экрана (луч камеры через текущую матрицу узла ящика: не зависит от места на пути переезда). */
  trayXAt(cssX: number, cssY: number): number {
    const { o, d } = rayInTray(this.stage.camera, this.stage.frames.tray, cssX, cssY, this.cssW, this.cssH);
    return trayXFromRay(o, d);
  }

  /** Ввод закрыт, пока идёт окно shake.fall_ms, а в ландшафте — пока ящик не доехал (max(fall_ms, старт переезда + forward_ms)). */
  get inputLocked(): boolean {
    if (this.flow.reversing) return true;
    if (this.phase !== 'shaking') return !this.flow.inputOpen(this.layout.orientation === 'landscape');
    return this.tray.clockMs < config.shake.fall_ms || !this.flow.inputOpen(this.layout.orientation === 'landscape');
  }

  takeSnapshot(): void {
    this.snapshot = this.tray.snapshot();
  }

  restoreSnapshot(): boolean {
    if (!this.snapshot) return false;
    this.removed.clear();
    this.tray.restore(this.snapshot, this.specMap);
    this.phase = 'heap';
    this.pendingShake = null;
    this.resetSlide();
    for (const id of this.specMap.keys()) this.items?.setVisible(id, this.tray.bodies.has(id));
    this.syncBodies();
    return true;
  }

  /** Луч камеры из точки экрана (css px, относительно холста) → первое тело лотка. */
  pickBody(cssX: number, cssY: number): number | null {
    const { o, d } = rayInTray(this.stage.camera, this.stage.frames.tray, cssX, cssY, this.cssW, this.cssH);
    return this.tray.pick([o.x, o.y, o.z], [d.x, d.y, d.z]);
  }

  /** «Взять тело»: удалить, соседи оседают сами. Время оседания — в lastTakeSettleMs. */
  takeBody(id: number): void {
    this.tray.remove(id);
    this.removed.add(id);
    this.items?.setVisible(id, false);
    this.lastTakeSettleMs = null;
    this.phase = 'shaking';
  }

  private prevVy = new Map<number, number>();
  private impactsLeft = 0;
  /** Удар: вертикальная скорость резко упала (min_speed_px_step из motion.fx.impact_puff). */
  private detectImpacts(): void {
    if (!this.hooks.onImpact) return;
    const minU = style.motion.fx.impact_puff.min_speed_px_step / 0.00833 / style.geometry.px_per_u;
    const m = config.physics.m_per_u;
    for (const [id, e] of this.tray.bodies) {
      const vy = e.body.linvel().y / m;
      const prev = this.prevVy.get(id) ?? 0;
      this.prevVy.set(id, vy);
      if (prev < -minU && vy > prev * 0.35 && this.impactsLeft > 0) {
        const t = e.body.translation();
        this.impactsLeft--;
        this.hooks.onImpact(t.x / m, t.y / m);
      }
    }
  }

  /** Облачек не больше заданного за встряску (motion.fx.impact_puff.max). */
  resetImpacts(): void {
    this.impactsLeft = style.motion.fx.impact_puff.max;
    this.prevVy.clear();
  }

  private syncBodies(): void {
    if (!this.items) return;
    if (this.fall?.active) for (const p of this.fall.tiers.poses()) this.items.setBody(p.id, { x: p.p[0], y: p.p[1], z: p.p[2] }, { x: p.q[0], y: p.q[1], z: p.q[2], w: p.q[3] });
    for (const p of this.tray.poses()) this.items.setBody(p.id, { x: p.p[0], y: p.p[1], z: p.p[2] }, { x: p.q[0], y: p.q[1], z: p.q[2], w: p.q[3] });
  }

  private physicsFrame(ms: number): void {
    if (this.phase === 'shelf') return;
    const hadBodies = this.tray.bodies.size > 0;
    const falling = this.fall !== null && this.fall.active;
    if (falling) {
      this.fall!.advance(ms);
      this.stage.shelfOffsetU = [...this.fall!.tiers.offset];
      this.stage.setLayout(this.layout, this.tiers);
    } else this.tray.advance(ms);
    this.detectImpacts();
    if (!hadBodies && this.tray.bodies.size > 0) this.hooks.onReleased?.();
    this.syncBodies();
    if (this.phase === 'shaking' && this.tray.settledAtMs !== null && this.tray.pendingCount === 0 && !falling) {
      this.stage.shelfOffsetU = null;
      this.stage.setLayout(this.layout, this.tiers);
      if (this.removed.size > 0) this.lastTakeSettleMs = this.tray.settledAtMs;
      this.phase = 'heap';
      if (!this.snapshot && this.removed.size === 0) this.takeSnapshot();
      this.hooks.onSettled?.();
    }
  }

  async setTheme(id: ThemeId): Promise<void> {
    await this.stage.setTheme(id);
    this.stage.setLayout(this.layout, this.tiers);
  }

  setProfile(p: ProfileName, manual = false): void {
    this.stage.setProfile(p);
    if (manual) this.governor.setProfile(p);
    this.hooks.onProfile?.(p);
  }

  /** Подписка на шаг после физики до отрисовки (используется физикой и панелью). */
  onStep(f: () => void): void {
    this.postStep.push(f);
  }

  // ---------- цикл ----------
  /**
   * Детерминированный режим стенда кадров (?det=1, только dev и build:measure): цикл rAF не идёт,
   * кадры гонит detAdvance фиксированным шагом, лампа и частицы стоят. Два прогона одной сборки дают одни и те же кадры.
   */
  detMode = false;

  /** Пройти кадры фиксированным шагом (ровно ceil(ms / DET_STEP_MS) кадров); только в режиме detMode. */
  detAdvance(ms: number): void {
    for (let i = Math.ceil(ms / DET_STEP_MS); i > 0; i--) this.frame(DET_STEP_MS / 1000, DET_STEP_MS);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    if (this.detMode) return;
    this.last = performance.now();
    const loop = (now: number): void => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      const ms = now - this.last;
      this.last = now;
      this.lastFrameMs = ms;
      this.frame(Math.min(ms, 100) / 1000, ms);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private frame(dt: number, ms: number): void {
    // переезд между раскладками при повороте окна
    if (this.from && this.pair) {
      const t = (performance.now() - this.transStart) / style.geometry.layouts.transition_ms;
      const target = this.currentLayout(this.pair);
      if (t >= 1) {
        this.layout = target;
        this.from = null;
      } else {
        this.layout = blendLayouts(this.from, target, easeInOut(t));
      }
      this.laidT = this.flow.t;
      this.stage.setLayout(this.layout, this.tiers);
    }
    // переезд ящика в ландшафте: шаг по кадру (на паузе стоит), раскладка по ходу
    if (!this.frozen) {
      const landscape = this.layout.orientation === 'landscape';
      if (this.flow.tick(ms, landscape, this.tray.settledAtMs !== null)) this.beginShake();
      if (this.phase === 'heap') this.flow.endShake(landscape);
    }
    if (!this.from && this.pair && (this.flow.moving || this.laidT !== this.flow.t)) this.syncLayout();
    if (!this.frozen) this.physicsFrame(Math.min(ms, 100));
    this.hooks.onFrame?.(dt, ms);
    for (const f of this.postStep) f();
    this.stage.update(this.detMode ? 0 : dt); // детерминированный режим: лампа стоит
    this.items?.update(this.frozen ? 0 : ms);
    this.stage.render();
    if (this.afterFrame.length) for (const cb of this.afterFrame.splice(0)) cb();
    if (this.frameCount === 0) this.onFirstFrame?.();
    this.frameCount++;
    const next = this.governor.frame(ms);
    if (next) this.setProfile(next);
  }
}
