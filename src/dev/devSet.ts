// Dev-набор: genSet (домен) → ItemSpec и слоты сцены. Куча от hue не зависит. В обычный dist/ не попадает.
import { config } from '../data/config';
import { neatShelf } from '../domain/arrange';
import { genSet } from '../domain/genSet';
import { hashSeed, mulberry32 } from '../domain/rng';
import { buildSpecs } from '../app/specs';
import type { ItemSpec, ShelfSlot } from '../scene/items';
import type { CatalogEntry } from '../scene/models/library';

export interface DevSet {
  level: number;
  tiers: number;
  specs: ItemSpec[];
  slots: Map<number, ShelfSlot>;
  sumW: number;
}

/** Набор уровня из genSet по config.json → levels[n]; стоит аккуратно (neatShelf). */
export function makeDevSet(lib: { entry(name: string): CatalogEntry }, level: number, setSeed: number): DevSet {
  const lv = config.levels[level - 1];
  if (!lv) throw new Error(`Нет уровня ${level}`);
  const set = genSet(lv, setSeed, config);
  const specs: ItemSpec[] = buildSpecs(lib, [...set.books, ...set.trinkets]);
  const rng = mulberry32(hashSeed(setSeed, lv.id + 2000));
  const cap = config.geometry.tier_cap_u;
  const slots = new Map<number, ShelfSlot>();
  neatShelf(set, lv.tiers, config).forEach((row, ti) => {
    let x = -cap / 2;
    for (const it of row) {
      slots.set(it.id, { tier: ti, x: x + it.w / 2, back: rng() * 2.4 });
      x += it.w;
    }
  });
  return { level, tiers: lv.tiers, specs, slots, sumW: specs.reduce((s, x) => s + x.w, 0) };
}

/** Предметы набора для физики без сцены (тесты, быстрый режим замера). */
export function toSimItems(set: DevSet): import('../physics/sim').SimItem[] {
  return set.specs.map((s) => {
    const slot = set.slots.get(s.id)!;
    return { id: s.id, box: s.box, isItem: s.kind === 'item', tier: slot.tier, x: slot.x };
  });
}
