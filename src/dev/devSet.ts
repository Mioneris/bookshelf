// Dev-набор: genSet (домен) → ItemSpec и слоты сцены. Куча от hue не зависит. В обычный dist/ не попадает.
import { config } from '../data/config';
import { neatShelf } from '../domain/arrange';
import { genSet } from '../domain/genSet';
import { hashSeed, mulberry32 } from '../domain/rng';
import type { Item } from '../domain/types';
import type { ItemSpec, ShelfSlot } from '../scene/items';
import type { CatalogEntry } from '../scene/models/library';

export interface DevSet {
  level: number;
  tiers: number;
  specs: ItemSpec[];
  slots: Map<number, ShelfSlot>;
  sumW: number;
}

const modelName = (it: Item): string => {
  if (it.kind === 'item') return `item_${it.ref}`;
  if (it.kind === 'mag') return `mag_t${it.hue}_h${it.hgt}`;
  if (it.kind === 'comic') return `comic_t${it.hue}_h${it.hgt}`;
  return `book_t${it.hue}_h${it.hgt}_w${it.w}`;
};

/** Набор уровня из genSet по config.json → levels[n]; стоит аккуратно (neatShelf). */
export function makeDevSet(lib: { entry(name: string): CatalogEntry }, level: number, setSeed: number): DevSet {
  const lv = config.levels[level - 1];
  if (!lv) throw new Error(`Нет уровня ${level}`);
  const set = genSet(lv, setSeed, config);
  const specs: ItemSpec[] = [...set.books, ...set.trinkets].map((it) => {
    const model = modelName(it);
    const e = lib.entry(model);
    const box: [number, number, number] =
      it.kind === 'item' ? [e.w_u!, e.h_u!, e.depth_u!] : (e.collider_u ?? [it.w, e.height_u ?? 0, e.depth_u ?? 0]);
    return { id: it.id, kind: it.kind, model, hue: Math.max(it.hue, 0), hgt: Math.max(it.hgt, 0), w: it.w, box };
  });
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
