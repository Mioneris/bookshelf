import { neatShelf } from '../domain/arrange';
import type { GenSet } from '../domain/genSet';
import type { DomainConfig } from '../domain/types';
import { hashSeed, mulberry32 } from '../domain/rng';
import type { Item } from '../domain/types';
import type { ItemSpec, ShelfSlot } from '../scene/items';
import type { CatalogEntry } from '../scene/models/library';

/** Имя модели предмета в каталоге. */
export const modelName = (it: Item): string => {
  if (it.kind === 'item') return `item_${it.ref}`;
  if (it.kind === 'mag') return `mag_t${it.hue}_h${it.hgt}`;
  if (it.kind === 'comic') return `comic_t${it.hue}_h${it.hgt}`;
  return `book_t${it.hue}_h${it.hgt}_w${it.w}`;
};

/** Предметы набора → описания для сцены и физики (коллайдер без запаса, размеры из каталога). */
export function buildSpecs(lib: { entry(name: string): CatalogEntry }, items: Item[]): ItemSpec[] {
  return items.map((it) => {
    const model = modelName(it);
    const e = lib.entry(model);
    const box: [number, number, number] = it.kind === 'item' ? [e.w_u!, e.h_u!, e.depth_u!] : (e.collider_u ?? [it.w, e.height_u ?? 0, e.depth_u ?? 0]);
    return { id: it.id, kind: it.kind, model, hue: Math.max(it.hue, 0), hgt: Math.max(it.hgt, 0), w: it.w, box };
  });
}

/** Слоты сцены из позиций домена; разброс назад (≤ 2,4 u) — от seed набора, стабилен для предмета. */
export function toShelfSlots(pos: Map<number, { tier: number; x: number }>, setSeed: number): Map<number, ShelfSlot> {
  const out = new Map<number, ShelfSlot>();
  for (const [id, p] of pos) out.set(id, { tier: p.tier, x: p.x, back: backOf(setSeed, id) });
  return out;
}

export const backOf = (setSeed: number, id: number): number => mulberry32(hashSeed(setSeed, id + 3000))() * 2.4;

/** Аккуратная расстановка набора для старта встряски (плотно слева): нужна, когда в домене полка уже пуста («Ещё встряска»). */
export function neatSlots(set: GenSet, tiers: number, cfg: DomainConfig): Map<number, ShelfSlot> {
  const out = new Map<number, ShelfSlot>();
  neatShelf(set, tiers, cfg).forEach((row, ti) => {
    let x = -cfg.geometry.tier_cap_u / 2;
    for (const it of row) {
      out.set(it.id, { tier: ti, x: x + it.w / 2, back: backOf(set.setSeed, it.id) });
      x += it.w;
    }
  });
  return out;
}
