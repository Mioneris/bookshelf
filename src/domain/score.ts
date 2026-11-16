import type { DomainConfig, GoalCfg, Item, LevelCfg, Shelf } from './types';
import { isTrinket } from './types';

const EPS = 1e-9;

/** Мера Кендалла по рангам: пары с равным рангом не считаются. */
function kendall(seq: Item[], key: 'hue' | 'hgt', dir: 'asc' | 'desc'): { inv: number; pairs: number } {
  let inv = 0;
  let pairs = 0;
  for (let i = 0; i < seq.length; i++) {
    for (let j = i + 1; j < seq.length; j++) {
      const a = seq[i]![key];
      const b = seq[j]![key];
      if (a === b) continue;
      pairs++;
      if (dir === 'asc' ? a > b : a < b) inv++;
    }
  }
  return { inv, pairs };
}

/** Предметы без мелочей: в оценке мелочи не участвуют, kind тоже. */
const bookTiers = (shelf: Shelf): Item[][] => shelf.map((t) => t.filter((it) => !isTrinket(it)));

export interface GoalScore {
  score: number;
  /** число пар с разными рангами (для уюта — 1) */
  pairs: number;
}

export function scoreOrder(goal: GoalCfg, shelf: Shelf): GoalScore {
  const key = goal.id === 'color' ? 'hue' : 'hgt';
  const dir = goal.dir ?? 'asc';
  const tiers = bookTiers(shelf);
  let inv = 0;
  let pairs = 0;
  if (goal.scope === 'tier') {
    for (const t of tiers) {
      const k = kendall(t, key, dir);
      inv += k.inv;
      pairs += k.pairs;
    }
  } else {
    const k = kendall(tiers.flat(), key, dir);
    inv = k.inv;
    pairs = k.pairs;
  }
  return { score: pairs === 0 ? 1 : 1 - inv / pairs, pairs };
}

/** Уют: w_color·C_color + w_height·C_height + w_fill·C_fill (мелочи не считаются). */
export function scoreCozy(shelf: Shelf, cfg: DomainConfig): number {
  const g = cfg.geometry;
  const w = cfg.cozy;
  let cs = 0;
  let cn = 0;
  let hs = 0;
  let hn = 0;
  const tiers = bookTiers(shelf);
  for (const t of tiers) {
    for (let i = 0; i + 1 < t.length; i++) {
      cs += Math.abs(t[i]!.hue - t[i + 1]!.hue) / (g.hue_ranks - 1);
      cn++;
      hs += Math.abs(t[i]!.hgt - t[i + 1]!.hgt) / (g.height_classes - 1);
      hn++;
    }
  }
  const cc = cn ? 1 - cs / cn : 1;
  const ch = hn ? 1 - hs / hn : 1;
  const fills = tiers.map((t) => t.reduce((s, b) => s + b.w, 0));
  const cf = 1 - (Math.max(...fills) - Math.min(...fills)) / g.tier_cap_u;
  return w.w_color * cc + w.w_height * ch + w.w_fill * cf;
}

export function scoreGoal(goal: GoalCfg, shelf: Shelf, cfg: DomainConfig): GoalScore {
  if (goal.id === 'cozy') return { score: scoreCozy(shelf, cfg), pairs: 1 };
  return scoreOrder(goal, shelf);
}

export interface LevelEval {
  scores: Record<string, number>;
  pairs: Record<string, number>;
  stars: number;
}

/** Звезда n засчитывается, если выполнены условия записи n и всех предыдущих. */
export function starsFor(scores: Record<string, number>, stars: Record<string, number>[]): number {
  let n = 0;
  for (let i = 0; i < stars.length; i++) {
    const ok = Object.entries(stars[i]!).every(([k, v]) => scores[k] !== undefined && scores[k]! >= v - EPS);
    if (!ok) break;
    n = i + 1;
  }
  return n;
}

export function evalLevel(level: Pick<LevelCfg, 'goals' | 'stars'>, shelf: Shelf, cfg: DomainConfig): LevelEval {
  const scores: Record<string, number> = {};
  const pairs: Record<string, number> = {};
  for (const goal of level.goals) {
    const r = scoreGoal(goal, shelf, cfg);
    scores[goal.id] = r.score;
    pairs[goal.id] = r.pairs;
  }
  return { scores, pairs, stars: starsFor(scores, level.stars) };
}

/** Уровень пройден: звёзд не меньше progress.pass_star. */
export const isPassed = (stars: number, cfg: DomainConfig): boolean => stars >= cfg.progress.pass_star;
