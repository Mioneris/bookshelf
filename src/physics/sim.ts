import { config } from '../data/config';
import { style } from '../data/style';
import { hashSeed, mulberry32 } from '../domain/rng';
import { physicsFromData } from './params';
import { releaseSchedule } from './shake';
import { TrayWorld, initRapier, type BodySpec } from './tray';

export interface SimItem extends BodySpec {
  tier: number;
  /** центр предмета по X от центра стеллажа, u */
  x: number;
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

/**
 * Быстрый режим: набор целиком без отрисовки, шаги подряд до сна всех или freeze_ms (+ запас).
 * Нет выхода из цикла по таймеру кадра — только по шагам.
 */
export async function runSet(items: SimItem[], orderSeed: number, world?: TrayWorld): Promise<SetMetrics> {
  const w = world ?? (await makeTrayWorld());
  w.clear();
  w.stepSamples.length = 0;
  scheduleShake(w, items, orderSeed);
  const maxMs = config.tray.freeze_ms + 3000;
  while (w.clockMs < maxMs && (w.settledAtMs === null || w.pendingCount > 0)) w.step();
  const o = w.overflowU();
  const samples = [...w.stepSamples].sort((a, b) => a - b);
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
  };
  if (!world) w.dispose();
  return m;
}
