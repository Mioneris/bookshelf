import type { DomainConfig, Item } from './types';

/** Занято на ярусе, u: предметы и мелочи. */
export const tierUsed = (tier: Item[]): number => tier.reduce((s, b) => s + b.w, 0);

/** Свободное место яруса, u. */
export const tierFree = (tier: Item[], cfg: DomainConfig): number => cfg.geometry.tier_cap_u - tierUsed(tier);

/** Помещается ли предмет шириной w (равенство — влезает). */
export const fitsTier = (tier: Item[], w: number, cfg: DomainConfig): boolean => w <= tierFree(tier, cfg) + 1e-9;

/** Верхняя граница суммы ширин набора уровня. */
export const setLimit = (tiers: number, cfg: DomainConfig): number => cfg.geometry.fill_max * tiers * cfg.geometry.tier_cap_u;
