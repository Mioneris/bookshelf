// «Моя полка»: семьи тем с изданиями и мелочью яруса (R-33 б). Чистая функция, без three и DOM.
import type { ShelfFamily } from '../layout/screens';

export interface FamiliesInput {
  /** порядок ярусов (style.json → collection.shelves) */
  families: string[];
  owned: string[];
  /** мелочь по семье (style.json → geometry.layouts.collection_trinkets): id из items.list */
  trinkets: Record<string, string>;
  /** items.list: id и ширина, px */
  items: { id: string; w: number }[];
  editionIds: (family: string) => string[];
  name: (family: string) => string;
  back: (family: string) => string;
}

/** Ярус семьи: свои издания, свой фон и мелочь своей темы — всегда, при любом числе полученных изданий. */
export function buildFamilies(i: FamiliesInput): ShelfFamily[] {
  return i.families.map((f) => {
    const id = i.trinkets[f];
    const item = i.items.find((x) => x.id === id);
    if (!id || !item) throw new Error(`collection_trinkets.${f}: нет мелочи «${String(id)}» в items.list`);
    return {
      family: f,
      back: i.back(f),
      name: i.name(f),
      editions: i.editionIds(f).map((e) => ({ id: e, owned: i.owned.includes(e) })),
      trinket: `item_${item.id}`,
      trinketW: item.w,
    };
  });
}
