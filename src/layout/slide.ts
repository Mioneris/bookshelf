// Переезд ящика в ландшафте (Ф2з, R-22/R-24): чистые функции. Без DOM и движка (ESLint).
// Правила: style.json → geometry.layouts.landscape.slide; числа переезда не здесь, а в данных.
import { projFactor, type GameLayout, type Rect, type SlideContext, type SlideData } from './layout';

/** smootherstep S(u) = 6u⁵ − 15u⁴ + 10u³ на [0, 1]. */
export const smootherstep = (u: number): number => {
  const x = u < 0 ? 0 : u > 1 ? 1 : u;
  return x * x * x * (x * (x * 6 - 15) + 10);
};

export interface SlideProgress {
  world: number;
  trayY: number;
  trayX: number;
}

/** Три прогресса переезда по t ∈ [0, 1] (style.json → slide.progress). */
export function slideProgress(t: number, p: SlideData['progress']): SlideProgress {
  return {
    world: smootherstep(t),
    trayY: smootherstep(Math.min(1, t / p.tray_y_until)),
    trayX: smootherstep(Math.max(0, (t - p.tray_x_from) / p.tray_x_span)),
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpRect = (a: Rect, b: Rect, t: number): Rect => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];

/**
 * Объемлющий прямоугольник ящика на экране (логические px): от верха задней стенки до низа переднего края пола,
 * ширина — перёд ящика на tray_front. Мир: опорная точка (anchor), масштаб ws, глаз (eyeX, eyeY).
 */
export function trayBounds(c: SlideContext, ws: number, anchor: [number, number], eye: [number, number], trayX: number, floorY: number): Rect {
  const zBack = c.trayBackU;
  const zFront = c.trayBackU + c.trayDepthU;
  const gB = projFactor(c, zBack);
  const gF = projFactor(c, zFront);
  const floorTop = anchor[1] + ws * floorY;
  const backTop = floorTop - ws * c.backHU * c.pxPerU;
  const floorBottom = floorTop + ws * c.wallU * c.pxPerU;
  const halfW = ((c.innerWU / 2 + c.wallU) * c.pxPerU) * ws;
  const cx = anchor[0] + ws * trayX;
  const top = eye[1] + (backTop - eye[1]) * gB;
  const bottom = eye[1] + (floorBottom - eye[1]) * gF;
  const left = eye[0] + (cx - halfW - eye[0]) * gF;
  const right = eye[0] + (cx + halfW - eye[0]) * gF;
  return [left, top, right - left, bottom - top];
}

/** Шнур на переезде: линейно между концами, но не ниже «верх идущего ящика − above − drop − pivotY» (R-47, v25): плафон остаётся выше ящика, пока тот проезжает под лампой. */
function slideCord(a: GameLayout, b: GameLayout, tray: Rect, w: number, c: SlideContext): number {
  const base = lerp(a.lamp.cord, b.lamp.cord, w);
  const r = c.lampCordRule;
  if (!r) return base;
  const pivotY = lerp(a.lamp.pivotY, b.lamp.pivotY, w);
  return Math.min(base, Math.max(r.min_px, tray[1] - r.above_tray_px - r.drop_px - pivotY));
}

/**
 * Раскладка в момент переезда t ∈ [0, 1] между «встряской» (a) и «работой» (b) одного и того же окна.
 * Мир (масштаб, опорная точка, глаз, панель, кнопки, лампа) идёт по world; ящик поднимается по trayY и уезжает по trayX.
 * В t = 0 и t = 1 возвращаются сами a и b (концы совпадают точно).
 */
export function slideLayout(a: GameLayout, b: GameLayout, t: number, p: SlideData['progress'], c: SlideContext): GameLayout {
  if (t <= 0) return a;
  if (t >= 1) return b;
  if (!a.trayWorld || !b.trayWorld) return b;
  const pr = slideProgress(t, p);
  const ws = lerp(a.worldScale, b.worldScale, pr.world);
  const anchor: [number, number] = [lerp(a.anchor[0], b.anchor[0], pr.world), lerp(a.anchor[1], b.anchor[1], pr.world)];
  const eyeAbovePx = lerp(a.eyeAbovePx, b.eyeAbovePx, pr.world);
  const eyeX = lerp(a.eyeX, b.eyeX, pr.world);
  const trayX = lerp(a.trayWorld.x, b.trayWorld.x, pr.trayX);
  const below = lerp(a.trayWorld.belowShelf, b.trayWorld.belowShelf, pr.trayY);
  // высота стеллажа в px мира при масштабе 1 — из зоны стеллажа (одинакова на обоих концах)
  const shelfH = a.zones.shelf[3] / a.worldScale;
  const shelfW = a.zones.shelf[2] / a.worldScale;
  const shelf: Rect = [anchor[0] - (shelfW * ws) / 2, anchor[1], shelfW * ws, shelfH * ws];
  const tray = trayBounds(c, ws, anchor, [eyeX, anchor[1] - eyeAbovePx], trayX, shelfH + below);
  return {
    ...b,
    worldScale: ws,
    eyeAbovePx,
    eyeX,
    anchor,
    trayWorld: { x: trayX, belowShelf: below },
    zones: {
      shelf,
      tray,
      top_bar: lerpRect(a.zones.top_bar, b.zones.top_bar, pr.world),
      buttons: lerpRect(a.zones.buttons, b.zones.buttons, pr.world),
    },
    lamp: { pivotX: lerp(a.lamp.pivotX, b.lamp.pivotX, pr.world), pivotY: lerp(a.lamp.pivotY, b.lamp.pivotY, pr.world), cord: slideCord(a, b, tray, pr.world, c) },
    position: null,
  };
}

/** Ход переезда по кадрам (не по таймеру физики): направление, прогресс t, длительность из данных. */
export type SlideDir = 'forward' | 'reverse';
export class SlideMachine {
  /** мс от «встряски» (0) до «работы» (forward_ms); считаем в мс, чтобы концы были точными */
  private ms: number;
  dir: SlideDir | null = null;
  constructor(private readonly data: Pick<SlideData, 'forward_ms' | 'reverse_ms'>) {
    this.ms = data.forward_ms;
  }
  /** t ∈ [0, 1]: 0 — «встряска», 1 — «работа» */
  get t(): number {
    return this.ms / this.data.forward_ms;
  }
  get moving(): boolean {
    return this.dir !== null;
  }
  begin(dir: SlideDir): void {
    if (this.dir) return;
    if (dir === 'forward' && this.ms >= this.data.forward_ms) return;
    if (dir === 'reverse' && this.ms <= 0) return;
    this.dir = dir;
  }
  /** Сдвиг на кадр, мс. Возвращает true, когда переезд закончился на этом кадре. Скорость: вперёд forward_ms, назад reverse_ms на весь путь. */
  advance(frameMs: number): boolean {
    if (!this.dir) return false;
    const fwd = this.dir === 'forward';
    const full = this.data.forward_ms;
    this.ms += (fwd ? 1 : -1) * frameMs * (full / (fwd ? this.data.forward_ms : this.data.reverse_ms));
    if (this.ms >= full - 1e-9 || this.ms <= 1e-9) {
      this.ms = this.ms >= full - 1e-9 ? full : 0;
      this.dir = null;
      return true;
    }
    return false;
  }
  /** Встать в точку пути t ∈ [0, 1] без хода (стенд кадров и dev-панель). */
  seek(t: number): void {
    this.ms = Math.max(0, Math.min(1, t)) * this.data.forward_ms;
    this.dir = null;
  }
  /** Мгновенно в конец (поворот в середине переезда, новый уровень). */
  jump(t: 0 | 1): void {
    this.ms = t * this.data.forward_ms;
    this.dir = null;
  }
}
