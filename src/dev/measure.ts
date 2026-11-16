// «Измерить N наборов»: быстрый режим без отрисовки (только Rapier). Только dev и build:measure.
import { style } from '../data/style';
import { runSet, makeTrayWorld, type SetMetrics } from '../physics/sim';
import { makeDevSet, toSimItems } from './devSet';
import type { CatalogEntry } from '../scene/models/library';

export interface HeapReport {
  level: number;
  sets: number;
  aboveRimPct: number;
  centerAboveRimPct: number;
  overflowMaxPx: number;
  overflowP95Px: number;
  settleMedianMs: number;
  settleP99Ms: number;
  freezeCount: number;
  insuranceCount: number;
  stepMsAvg: number;
  stepMsP95: number;
  /** насколько ниже 59 px запаса ландшафта до чипов (spec) */
  deeper59Pct: number;
}

const pct = (a: number[], q: number): number => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
};

export async function measureLevel(lib: { entry(n: string): CatalogEntry }, level: number, n: number, onProgress?: (i: number) => void): Promise<HeapReport> {
  const w = await makeTrayWorld();
  const res: SetMetrics[] = [];
  for (let i = 0; i < n; i++) {
    const seed = 1000 + i;
    const set = makeDevSet(lib, level, seed);
    res.push(await runSet(toSimItems(set), seed, w));
    onProgress?.(i);
    if (i % 5 === 4) await new Promise((r) => setTimeout(r, 0)); // дать странице дышать
  }
  w.dispose();
  const over = res.map((r) => r.overflowPx);
  return {
    level,
    sets: n,
    aboveRimPct: (100 * res.filter((r) => r.anyAboveRim).length) / n,
    centerAboveRimPct: (100 * res.filter((r) => r.centerAboveRim).length) / n,
    overflowMaxPx: Math.max(...over),
    overflowP95Px: pct(over, 0.95),
    settleMedianMs: pct(res.map((r) => r.settleMs), 0.5),
    settleP99Ms: pct(res.map((r) => r.settleMs), 0.99),
    freezeCount: res.filter((r) => r.frozen).length,
    insuranceCount: res.reduce((s, r) => s + r.insurance, 0),
    stepMsAvg: res.reduce((s, r) => s + r.stepMsAvg, 0) / n,
    stepMsP95: pct(res.map((r) => r.stepMsP95), 0.95),
    deeper59Pct: (100 * res.filter((r) => r.overflowPx > 59).length) / n,
  };
}

export const RIM_PX = style.render3d.tray.rim_h_u * style.geometry.px_per_u;
