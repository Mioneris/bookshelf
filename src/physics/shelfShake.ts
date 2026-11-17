// Качка стеллажа при встряске (Ф2ж): чистые функции без Rapier и three. Числа — motion.shake (style.json) и shake.z_* (config.json).
export interface ShelfShakeParams {
  duration_ms: number;
  period_ms: number;
  amp_x_px: number;
  amp_y_px: number;
  /** config.json → shake.z_* */
  z_amp_px: number;
  z_period_ms: number;
  z_saw_k: number;
  z_dir: 1 | -1;
  px_per_u: number;
}

/** Огибающая motion.shake: sin(pi k)^0.7 · (1 − 0,35 k), k = t / duration; вне окна — 0. */
export function shakeEnvelope(tMs: number, durationMs: number): number {
  const k = tMs / durationMs;
  if (k <= 0 || k >= 1) return 0;
  return Math.pow(Math.sin(Math.PI * k), 0.7) * (1 - 0.35 * k);
}

/** Смещение стеллажа по z, u: z = A · env · (sin θ − k · sin 2θ) · dir, θ = 2π t / z_period. Быстрый ход назад, медленный вперёд. */
export function shelfZ(tMs: number, p: ShelfShakeParams): number {
  const th = (2 * Math.PI * tMs) / p.z_period_ms;
  return (p.z_amp_px / p.px_per_u) * shakeEnvelope(tMs, p.duration_ms) * (Math.sin(th) - p.z_saw_k * Math.sin(2 * th)) * p.z_dir;
}

/** Смещение стеллажа по x и y, u (как у картинки в 0.1.0, motion.shake). */
export function shelfXY(tMs: number, p: ShelfShakeParams): [number, number] {
  const env = shakeEnvelope(tMs, p.duration_ms);
  const ph = (tMs / p.period_ms) * 2 * Math.PI;
  return [(p.amp_x_px * env * Math.sin(ph)) / p.px_per_u, (p.amp_y_px * env * Math.abs(Math.sin(ph / 2))) / p.px_per_u];
}

/** Режим доигрывается до конца встряски: «падение» только в портрете, ландшафт — правило B (допущение 37). */
export type FallMode = 'fall' | 'rule_b';
export function fallModeFor(orientation: 'portrait' | 'landscape'): FallMode {
  return orientation === 'portrait' ? 'fall' : 'rule_b';
}

/** Хранитель режима: фиксируется в начале встряски, поворот до её конца ничего не меняет. */
export class FallModeLatch {
  private mode: FallMode | null = null;
  begin(orientation: 'portrait' | 'landscape'): FallMode {
    return (this.mode = fallModeFor(orientation));
  }
  get current(): FallMode | null {
    return this.mode;
  }
  end(): void {
    this.mode = null;
  }
}

export interface InsuranceBody {
  /** центр тела в системе стеллажа, u */
  y: number;
  /** y пола его яруса, u (верх доски) */
  floorY: number;
  /** z центра и передний край доски, u */
  z: number;
  boardFrontZ: number;
  /** половина ширины коробки по z — тело «на кромке», если центр ещё над доской, но коробка свисает */
  halfZ: number;
}

/**
 * Страховка B: тело не ушло с яруса. Не ушло — центр не ниже своего пола (над доской) ИЛИ лежит на кромке
 * (центр над доской, но дальше края на меньше половины своей глубины). Ушедшее вниз за кромку — уже падает само.
 */
export function stuckOnShelf(b: InsuranceBody): boolean {
  const aboveFloor = b.y >= b.floorY;
  const onEdge = b.z > b.boardFrontZ - b.halfZ && b.z <= b.boardFrontZ + b.halfZ;
  return aboveFloor || onEdge;
}
