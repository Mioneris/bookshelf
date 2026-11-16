import { tierUsed } from './capacity';
import type { GenSet } from './genSet';
import { hashSeed, mulberry32, shuffle } from './rng';
import { scoreCozy } from './score';
import type { DomainConfig, Item, LevelCfg, Shelf } from './types';

const EPS = 1e-9;
const emptyTiers = (n: number): Item[][] => Array.from({ length: n }, () => []);
const byHueHgt = (a: Item, b: Item): number => a.hue - b.hue || a.hgt - b.hgt || a.id - b.id;

/** Последовательно по ярусам: ярус заполняем, пока влезает. */
export function sequentialFill(sorted: Item[], nTiers: number, cap: number): Shelf {
  const tiers = emptyTiers(nTiers);
  let t = 0;
  let u = 0;
  for (const b of sorted) {
    if (u + b.w > cap + EPS && t < nTiers - 1) {
      t++;
      u = 0;
    }
    tiers[t]!.push(b);
    u += b.w;
  }
  return tiers;
}

/**
 * Стартовая «аккуратная» полка: по оттенку, затем по высоте; ярусы выровнены по заполнению;
 * мелочи между предметами (место — по seed набора). Ярус не переполняется.
 */
export function neatShelf(set: GenSet, tiers: number, cfg: DomainConfig): Shelf {
  const cap = cfg.geometry.tier_cap_u;
  const rng = mulberry32(hashSeed(set.setSeed, set.level + 1000));
  const order: Item[] = set.books.slice().sort(byHueHgt);
  for (const t of set.trinkets) order.splice(Math.floor(rng() * (order.length + 1)), 0, t);
  const total = order.reduce((s, x) => s + x.w, 0);
  const perTier = Math.min(cap, Math.ceil(total / tiers));
  const rows = emptyTiers(tiers);
  let tier = 0;
  let used = 0;
  for (const s of order) {
    if (tier < tiers - 1 && (used + s.w > perTier + EPS || used + s.w > cap + EPS)) {
      tier++;
      used = 0;
    }
    rows[tier]!.push(s);
    used += s.w;
  }
  return rows;
}

function climbCozy(tiers: Item[][], cap: number, cfg: DomainConfig, rng: () => number, iters: number): number {
  let cur = scoreCozy(tiers, cfg);
  const T = tiers.length;
  for (let it = 0; it < iters; it++) {
    const t1 = Math.floor(rng() * T);
    if (!tiers[t1]!.length) continue;
    const i1 = Math.floor(rng() * tiers[t1]!.length);
    const t2 = Math.floor(rng() * T);
    if (rng() < 0.5) {
      const b = tiers[t1]![i1]!;
      if (t1 !== t2 && tierUsed(tiers[t2]!) + b.w > cap + EPS) continue;
      tiers[t1]!.splice(i1, 1);
      const j = Math.floor(rng() * (tiers[t2]!.length + 1));
      tiers[t2]!.splice(j, 0, b);
      const s = scoreCozy(tiers, cfg);
      if (s >= cur - EPS) cur = s;
      else {
        tiers[t2]!.splice(j, 1);
        tiers[t1]!.splice(i1, 0, b);
      }
    } else {
      if (!tiers[t2]!.length) continue;
      const i2 = Math.floor(rng() * tiers[t2]!.length);
      if (t1 === t2 && i1 === i2) continue;
      const a = tiers[t1]![i1]!;
      const b = tiers[t2]![i2]!;
      if (t1 !== t2 && (tierUsed(tiers[t1]!) - a.w + b.w > cap + EPS || tierUsed(tiers[t2]!) - b.w + a.w > cap + EPS)) continue;
      tiers[t1]![i1] = b;
      tiers[t2]![i2] = a;
      const s = scoreCozy(tiers, cfg);
      if (s >= cur - EPS) cur = s;
      else {
        tiers[t1]![i1] = a;
        tiers[t2]![i2] = b;
      }
    }
  }
  return cur;
}

function cozyBest(level: LevelCfg, books: Item[], cfg: DomainConfig, seed: number): Shelf {
  const cap = cfg.geometry.tier_cap_u;
  const T = level.tiers;
  const rng = mulberry32(hashSeed(seed, 777));
  let best: Shelf | null = null;
  let bestS = -1;
  for (let r = 0; r < 14; r++) {
    let tiers: Item[][];
    if (r === 0) {
      const sorted = books.slice().sort(byHueHgt);
      const target = sorted.reduce((s, b) => s + b.w, 0) / T;
      tiers = emptyTiers(T);
      let t = 0;
      let u = 0;
      for (const b of sorted) {
        if (u >= target - EPS && t < T - 1) {
          t++;
          u = 0;
        }
        tiers[t]!.push(b);
        u += b.w;
      }
    } else {
      tiers = emptyTiers(T);
      for (const b of shuffle(books.slice(), rng)) {
        let k = 0;
        for (let i = 1; i < T; i++) if (tierUsed(tiers[i]!) < tierUsed(tiers[k]!)) k = i;
        tiers[k]!.push(b);
      }
    }
    if (tiers.some((t) => tierUsed(t) > cap + EPS)) continue;
    const s = climbCozy(tiers, cap, cfg, rng, 2500);
    if (s > bestS) {
      bestS = s;
      best = tiers.map((t) => t.slice());
    }
  }
  return best ?? sequentialFill(books.slice().sort(byHueHgt), T, cap);
}

/** Эталонная расстановка (без мелочей): подсказка и проверки. Прототип — referenceTiers. */
export function referenceShelf(level: LevelCfg, books: Item[], cfg: DomainConfig, seed: number): Shelf {
  const cap = cfg.geometry.tier_cap_u;
  if (level.goals.some((g) => g.id === 'cozy')) return cozyBest(level, books, cfg, seed);
  if (level.aligned && level.goals.length === 2) {
    const cg = level.goals.find((g) => g.id === 'color');
    const hg = level.goals.find((g) => g.id === 'height');
    if (cg && hg) {
      const hues = [...new Set(books.map((b) => b.hue))].sort((a, b) => (cg.dir === 'asc' ? a - b : b - a));
      if (hues.length === level.tiers) {
        return hues.map((h) =>
          books.filter((b) => b.hue === h).sort((a, b) => (hg.dir === 'asc' ? a.hgt - b.hgt : b.hgt - a.hgt) || a.id - b.id),
        );
      }
    }
  }
  const goal = level.goals[0]!;
  const key = goal.id === 'color' ? 'hue' : 'hgt';
  const key2 = key === 'hue' ? 'hgt' : 'hue';
  const sgn = goal.dir === 'desc' ? -1 : 1;
  const sorted = books.slice().sort((a, b) => sgn * (a[key] - b[key]) || a[key2] - b[key2] || a.id - b.id);
  return sequentialFill(sorted, level.tiers, cap);
}

export interface HintSlot {
  itemId: number;
  tier: number;
  /** индекс вставки по порядку чтения эталона (допущение 12) */
  index: number;
}

/**
 * Подсказка: слоты для следующих `charges` предметов из лотка в порядке чтения эталона.
 * Слот — индекс вставки в эталоне; если расстановка игрока расходится, слот всё равно по эталону.
 */
export function hintSlots(reference: Shelf, inTray: ReadonlySet<number>, charges: number): HintSlot[] {
  const out: HintSlot[] = [];
  for (let t = 0; t < reference.length; t++) {
    const row = reference[t]!;
    for (let i = 0; i < row.length; i++) {
      if (out.length >= charges) return out;
      if (inTray.has(row[i]!.id)) out.push({ itemId: row[i]!.id, tier: t, index: i });
    }
  }
  return out;
}
