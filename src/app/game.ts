import { style, type ThemeId } from '../data/style';
import { blendLayouts, computeGameLayout, easeInOut, type GameLayout, type LayoutData, type SafeInsets, NO_INSETS } from '../layout/layout';
import { ItemField, type ItemSpec, type ShelfSlot } from '../scene/items';
import { ModelLibrary } from '../scene/models/library';
import { UiProbe } from '../scene/probe';
import { QualityGovernor, type ProfileName } from '../scene/quality';
import { Stage } from '../scene/stage';
import { loadFonts } from '../scene/text/fonts';

const layoutData = { ref_screen: style.geometry.ref_screen, layouts: style.geometry.layouts } as unknown as LayoutData;

export interface Hooks {
  /** каждый кадр до отрисовки; dt — секунды */
  onFrame?: (dt: number, frameMs: number) => void;
  onProfile?: (p: ProfileName) => void;
}

/** Сборка: сцена, предметы, проба интерфейса, цикл, раскладка с плавным переездом, профили, потеря контекста. */
export class Game {
  stage!: Stage;
  lib!: ModelLibrary;
  items: ItemField | null = null;
  probe!: UiProbe;
  readonly governor = new QualityGovernor('full');
  hooks: Hooks = {};
  insets: SafeInsets = NO_INSETS;
  layout!: GameLayout;
  tiers = 3;
  frameCount = 0;
  lastFrameMs = 16.7;
  running = false;
  contextLostCount = 0;

  private target: GameLayout | null = null;
  private from: GameLayout | null = null;
  private transStart = 0;
  private cssW = 1;
  private cssH = 1;
  private last = 0;
  private raf = 0;
  private readonly postStep: (() => void)[] = [];

  constructor(private readonly canvas: HTMLCanvasElement) {}

  async init(): Promise<void> {
    const [lib] = await Promise.all([ModelLibrary.load(8), loadFonts()]);
    this.lib = lib;
    this.stage = new Stage({ canvas: this.canvas, lib });
    lib.clampAnisotropy(this.stage.renderer.capabilities.getMaxAnisotropy());
    this.probe = new UiProbe(this.stage);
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

  private relayout(first: boolean): void {
    const next = computeGameLayout(layoutData, this.cssW, this.cssH, this.insets);
    if (first || !this.layout) {
      this.layout = next;
      this.target = next;
      this.from = null;
    } else if (next.orientation !== this.layout.orientation) {
      // поворот: плавный переезд за geometry.layouts.transition_ms, сцена не пересоздаётся
      this.from = this.layout;
      this.target = next;
      this.transStart = performance.now();
    } else {
      this.target = next;
      this.from = null;
      this.layout = next;
    }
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
    for (const s of specs) {
      const slot = slots.get(s.id);
      if (slot) this.items.setShelf(s.id, slot);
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
  start(): void {
    if (this.running) return;
    this.running = true;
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
    // переезд между раскладками
    if (this.from && this.target) {
      const t = (performance.now() - this.transStart) / style.geometry.layouts.transition_ms;
      if (t >= 1) {
        this.layout = this.target;
        this.from = null;
      } else {
        this.layout = blendLayouts(this.from, this.target, easeInOut(t));
      }
      this.stage.setLayout(this.layout, this.tiers);
    }
    this.hooks.onFrame?.(dt, ms);
    for (const f of this.postStep) f();
    this.stage.update(dt);
    this.items?.update();
    this.probe.update();
    this.stage.render();
    this.frameCount++;
    const next = this.governor.frame(ms);
    if (next) this.setProfile(next);
  }
}
