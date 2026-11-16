import type { DomainConfig } from './types';

/** Генератор случайных [0, 1): порт, тест подставляет значения. */
export type Rand = () => number;

export interface CollectionState {
  owned: string[];
  pity: number;
}

export const editionIds = (family: string, cfg: DomainConfig): string[] =>
  Array.from({ length: cfg.rare.editions_per_family }, (_, i) => `${family}_${i + 1}`);

export const allEditions = (families: string[], cfg: DomainConfig): string[] => families.flatMap((f) => editionIds(f, cfg));

/** Первый шанс в жизни: ничего не собрано и pity 0 (гарантированный шанс всегда выпадает). */
export const isFirstRoll = (c: CollectionState): boolean => c.owned.length === 0 && c.pity === 0;

/** Все издания собраны: панель редкого не показывается. */
export const collectionComplete = (c: CollectionState, families: string[], cfg: DomainConfig): boolean =>
  allEditions(families, cfg).every((id) => c.owned.includes(id));

/** Шанс: p_by_star[stars] + pity·pity_step, ×double_mult при двойном шансе, не выше p_cap; ★ шанса не даёт. */
export function rareChance(stars: number, c: CollectionState, doubled: boolean, cfg: DomainConfig): number {
  const r = cfg.rare;
  if (stars < 2) return 0;
  if (isFirstRoll(c) && r.first_guaranteed) return 1;
  const p = (r.p_by_star[String(stars)] ?? 0) + c.pity * r.pity_step;
  return Math.min(p * (doubled ? r.double_mult : 1), r.p_cap);
}

/** Издание: из неполученных своей семьи, иначе из любой другой; null, если всё собрано. */
export function pickEdition(family: string, families: string[], owned: string[], rand: Rand, cfg: DomainConfig): string | null {
  let pool = editionIds(family, cfg).filter((id) => !owned.includes(id));
  if (!pool.length) pool = allEditions(families, cfg).filter((id) => !owned.includes(id));
  if (!pool.length) return null;
  return pool[Math.floor(rand() * pool.length)]!;
}

export interface RollResult {
  chance: number;
  /** выпавшее издание или null */
  edition: string | null;
  collection: CollectionState;
}

/** Розыгрыш: удача кладёт издание и сбрасывает pity, неудача — pity + 1. Вход не меняется. */
export function rollRare(stars: number, family: string, families: string[], c: CollectionState, doubled: boolean, rand: Rand, cfg: DomainConfig): RollResult {
  const chance = rareChance(stars, c, doubled, cfg);
  if (chance <= 0 || collectionComplete(c, families, cfg)) return { chance: 0, edition: null, collection: { owned: [...c.owned], pity: c.pity } };
  if (rand() < chance) {
    const edition = pickEdition(family, families, c.owned, rand, cfg);
    if (edition) return { chance, edition, collection: { owned: [...c.owned, edition], pity: 0 } };
  }
  return { chance, edition: null, collection: { owned: [...c.owned], pity: c.pity + 1 } };
}
