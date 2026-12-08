// Типы домена. Чистые данные: ни three, ни Rapier, ни DOM.
export type Kind = 'book' | 'mag' | 'comic' | 'item';

/** Предмет полки. Мелочь: kind 'item', hue и hgt −1, ref — id из items.list. */
export interface Item {
  id: number;
  kind: Kind;
  hue: number;
  hgt: number;
  w: number;
  ref?: string;
}

/** Полка: ярусы сверху вниз, ярус слева направо. */
export type Shelf = Item[][];

export interface GoalCfg {
  id: 'color' | 'height' | 'cozy';
  dir?: 'asc' | 'desc';
  scope?: 'all' | 'tier';
}
export interface LevelCfg {
  id: number;
  theme: string;
  tiers: number;
  books: number;
  items: number;
  mags: number;
  comics: number;
  hues: number;
  hgt: number;
  aligned?: boolean;
  goals: GoalCfg[];
  stars: Record<string, number>[];
}
export interface KindCfg {
  w_u: number | number[];
  hgt: number[];
}

/** config.json → junction (spec «Стыки: живой отклик»): after — светятся верные стыки поставленных предметов, off — нет. */
export interface JunctionCfg {
  show: 'after' | 'off';
  from_level: number;
  cozy_steps_max: number;
}

/** Что домен знает о config.json. Конфиг приходит аргументом. */
export interface DomainConfig {
  geometry: { thickness_u: number[]; height_classes: number; tier_cap_u: number; fill_max: number; hue_ranks: number };
  kinds: { book: KindCfg; mag: KindCfg; comic: KindCfg };
  cozy: { w_color: number; w_height: number; w_fill: number };
  rare: { p_by_star: Record<string, number>; pity_step: number; p_cap: number; double_mult: number; editions_per_family: number; first_guaranteed: boolean };
  hint: { charges: number; source: string };
  progress: { pass_star: number };
  junction: JunctionCfg;
  items: { list: { id: string; w_u: number }[] };
}

export const isTrinket = (it: Item): boolean => it.kind === 'item';
