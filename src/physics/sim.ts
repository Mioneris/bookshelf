import { config } from '../data/config';
import { style } from '../data/style';
import { hashSeed, mulberry32 } from '../domain/rng';
import { physicsFromData } from './params';
import { releaseSchedule } from './shake';
import { TrayWorld, initRapier, type BodySpec } from './tray';
import { FallSession, makeFallSession } from './fall';
import type { TierGeom } from './tiers';
/** Режим быстрого замера: 'fall' — тела на ярусах (обе ориентации), 'rule_b' — выпуск по правилу B как в 0.1.0 (только для сравнения в замерах). */
export type FallMode = 'fall' | 'rule_b';

export interface SimItem extends BodySpec {
  tier: number;
  /** центр предмета по X от центра стеллажа, u */
  x: number;
  /** разброс назад на ярусе, u (ShelfSlot.back) */
  back?: number;
}

export interface SetMetrics {
  /** хотя бы центр тела выше rim_h_u / верх тела выше */
  centerAboveRim: boolean;
  anyAboveRim: boolean;
  overflowU: number;
  overflowPx: number;
  /** время до сна всех, мс от начала встряски (freeze_ms, если заморозка) */
  settleMs: number;
  frozen: boolean;
  insurance: number;
  stepMsAvg: number;
  stepMsP95: number;
  bodies: number;
  /** тела в ящике на конец (после страховки) */
  outside: number;
  /** режим «падение»: вышли сами / снято страховкой B / макс. число не спящих тел обоих миров */
  self: number;
  insuredB: number;
  maxDynamic: number;
  /** падение: время, когда последнее тело ушло с яруса, мс (null — нет падения или не ушли) */
  lastLeftMs: number | null;
  /** падение: шаг мира ярусов, мс (среднее / p95) */
  tierStepMsAvg: number;
  tierStepMsP95: number;
}

/** Новый мир лотка по данным. */
export async function makeTrayWorld(): Promise<TrayWorld> {
  await initRapier();
  const { ph, tray, surf } = physicsFromData();
  return new TrayWorld(ph, tray, surf);
}

/** Запланировать встряску: выпуск по motion.shake, сторона волны случайная (order_seed). */
export function scheduleShake(w: TrayWorld, items: SimItem[], orderSeed: number): { side: -1 | 1; lastMs: number } {
  const rng = mulberry32(hashSeed(orderSeed, 4242));
  w.seed(hashSeed(orderSeed, 99));
  const ev = releaseSchedule(
    items.map((i) => ({ id: i.id, tier: i.tier, x: i.x })),
    style.motion.shake,
    rng,
  );
  const byId = new Map(items.map((i) => [i.id, i]));
  w.setWaveSide(ev[0]?.side ?? 1);
  w.beginShake();
  for (const e of ev) {
    const it = byId.get(e.id)!;
    w.scheduleRelease(it, e.atMs, it.x);
  }
  return { side: ev[0]?.side ?? 1, lastMs: ev[ev.length - 1]?.atMs ?? 0 };
}

function noGeom(): never {
  throw new Error('runSet: для режима fall нужна geom (tierGeomFromData с bounds_u shelf_board из catalog.json)');
}

export interface RunOptions {
  world?: TrayWorld;
  /** режим встряски: 'fall' — тела на ярусах (портрет), 'rule_b' — как в 0.1.0 */
  mode?: FallMode;
  /** геометрия стеллажа для 'fall' */
  geom?: TierGeom;
}

/**
 * Быстрый режим: набор целиком без отрисовки, шаги подряд до сна всех или freeze_ms (+ запас).
 * Нет выхода из цикла по таймеру кадра — только по шагам.
 */
export async function runSet(items: SimItem[], orderSeed: number, worldOrOpts?: TrayWorld | RunOptions): Promise<SetMetrics> {
  const opts: RunOptions = worldOrOpts instanceof TrayWorld ? { world: worldOrOpts } : (worldOrOpts ?? {});
  const w = opts.world ?? (await makeTrayWorld());
  w.clear();
  w.stepSamples.length = 0;
  const fall: FallSession | null = opts.mode === 'fall' ? await makeFallSession(w, opts.geom ?? noGeom()) : null;
  let lastLeftMs: number | null = null;
  if (fall) {
    w.seed(hashSeed(orderSeed, 99));
    w.beginShake();
    fall.place(items.map((i) => ({ id: i.id, box: i.box, isItem: i.isItem, tier: i.tier, x: i.x, back: i.back ?? 0 })));
    fall.begin();
  } else scheduleShake(w, items, orderSeed);
  const maxMs = config.tray.freeze_ms + 3000;
  while (w.clockMs < maxMs && (w.settledAtMs === null || w.pendingCount > 0 || (fall !== null && fall.active))) {
    if (fall) {
      const before = fall.tiers.bodies.size;
      fall.step();
      if (before > 0 && fall.tiers.bodies.size === 0) lastLeftMs = fall.tiers.clockMs;
    }
    w.step();
  }
  const o = w.overflowU();
  const samples = [...w.stepSamples].sort((a, b) => a - b);
  const tierSamples = [...(fall?.stats.tierStepMsSamples ?? [])].sort((a, b) => a - b);
  const tierAvg = tierSamples.reduce((s, x) => s + x, 0) / Math.max(1, tierSamples.length);
  const m: SetMetrics = {
    centerAboveRim: w.anyCenterAboveRim(),
    anyAboveRim: o > 0,
    overflowU: o,
    overflowPx: o * style.geometry.px_per_u,
    settleMs: w.settledAtMs ?? w.clockMs,
    frozen: w.frozen,
    insurance: w.stats.insuranceCount,
    stepMsAvg: samples.reduce((s, x) => s + x, 0) / Math.max(1, samples.length),
    stepMsP95: samples[Math.floor(samples.length * 0.95)] ?? 0,
    bodies: w.bodies.size,
    outside: 0,
    self: fall?.stats.self ?? 0,
    insuredB: fall?.stats.insured ?? 0,
    maxDynamic: fall?.stats.maxDynamic ?? 0,
    lastLeftMs,
    tierStepMsAvg: tierAvg,
    tierStepMsP95: tierSamples[Math.floor(tierSamples.length * 0.95)] ?? 0,
  };
  fall?.dispose();
  if (!opts.world) w.dispose();
  return m;
}
