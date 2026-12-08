// Стыки: живой отклик (spec «Стыки: живой отклик», R-48). Чистая функция от полки и целей уровня.
import type { DomainConfig, GoalCfg, Item, Shelf } from './types';
import { isTrinket } from './types';

/** Место предмета: [ярус, индекс на ярусе вместе с мелочами]. */
export type Pos = readonly [tier: number, index: number];

/** Стык — пара соседей в цепочке, которую судит цель; a слева (раньше в порядке чтения), b справа. */
export interface Junction {
  a: Pos;
  b: Pos;
  ok: boolean;
}

interface Placed {
  pos: Pos;
  item: Item;
}

/** Предметы яруса без мелочей, с их местами: мелочь стык не разрывает. */
const placedTiers = (shelf: Shelf): Placed[][] =>
  shelf.map((tier, t) => tier.flatMap((item, i) => (isTrinket(item) ? [] : [{ pos: [t, i] as const, item }])));

/** Цепочки цели: scope all (color, height) — все ярусы подряд, иначе (tier, cozy) — каждый ярус отдельно. */
function chains(goal: GoalCfg, tiers: Placed[][]): Placed[][] {
  const acrossTiers = goal.id !== 'cozy' && goal.scope !== 'tier';
  return acrossTiers ? [tiers.flat()] : tiers;
}

/** Верен ли стык a → b по одной цели. */
function judge(goal: GoalCfg, a: Item, b: Item, cfg: Pick<DomainConfig, 'junction'>): boolean {
  if (goal.id === 'cozy') return Math.abs(a.hue - b.hue) + Math.abs(a.hgt - b.hgt) <= cfg.junction.cozy_steps_max;
  const key = goal.id === 'color' ? 'hue' : 'hgt';
  return (goal.dir ?? 'asc') === 'asc' ? a[key] <= b[key] : a[key] >= b[key];
}

const posKey = (a: Pos, b: Pos): string => `${a[0]},${a[1]},${b[0]},${b[1]}`;
const byReading = (x: Junction, y: Junction): number => x.a[0] - y.a[0] || x.a[1] - y.a[1] || x.b[0] - y.b[0] || x.b[1] - y.b[1];

/**
 * Стыки полки в порядке чтения. Стык, который судят несколько целей, верен, если верен по всем;
 * стык через границу ярусов судит только цель со scope all.
 */
export function junctions(shelf: Shelf, goals: readonly GoalCfg[], cfg: Pick<DomainConfig, 'junction'>): Junction[] {
  const tiers = placedTiers(shelf);
  const found = new Map<string, Junction>();
  for (const goal of goals) {
    for (const chain of chains(goal, tiers)) {
      for (let i = 0; i + 1 < chain.length; i++) {
        const a = chain[i]!;
        const b = chain[i + 1]!;
        const ok = judge(goal, a.item, b.item, cfg);
        const key = posKey(a.pos, b.pos);
        const seen = found.get(key);
        if (seen) seen.ok &&= ok;
        else found.set(key, { a: a.pos, b: b.pos, ok });
      }
    }
  }
  return [...found.values()].sort(byReading);
}

/** Все стыки верны (пустой список — тоже). */
export const allJunctionsOk = (list: readonly Junction[]): boolean => list.every((j) => j.ok);
