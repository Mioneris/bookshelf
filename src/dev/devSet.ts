// Dev-набор — заглушка вместо genSet (Ф2б). Куча от hue не зависит. В обычный dist/ не попадает.
import { config } from '../data/config';
import { hashSeed, mulberry32, shuffle, spreadRanks } from '../domain/rng';
import type { ItemSpec, ShelfSlot } from '../scene/items';
import type { CatalogEntry } from '../scene/models/library';

const nearest = (rank: number, ranks: number[]): number => ranks.reduce((b, r) => (Math.abs(r - rank) < Math.abs(b - rank) ? r : b), ranks[0]!);

export interface DevSet {
  level: number;
  tiers: number;
  specs: ItemSpec[];
  slots: Map<number, ShelfSlot>;
  sumW: number;
}

/** Набор уровня по config.json → levels[n]. Σw ≤ fill_max × tiers × tier_cap_u. */
export function makeDevSet(lib: { entry(name: string): CatalogEntry }, level: number, setSeed: number): DevSet {
  const lv = config.levels[level - 1];
  if (!lv) throw new Error(`Нет уровня ${level}`);
  const g = config.geometry;
  const rng = mulberry32(hashSeed(setSeed, lv.id));
  const limit = g.fill_max * lv.tiers * g.tier_cap_u;
  const hueR = spreadRanks(lv.hues, g.hue_ranks - 1);
  const hgtR = spreadRanks(lv.hgt, g.height_classes - 1);
  const plain = lv.books - lv.mags - lv.comics;
  const itemIds = shuffle(
    config.items.list.map((x) => x.id),
    rng,
  ).slice(0, lv.items);

  for (let attempt = 0; attempt < 300; attempt++) {
    const hues: number[] = [];
    const hgts: number[] = [];
    for (let i = 0; i < lv.books; i++) {
      hues.push(hueR[i % hueR.length]!);
      hgts.push(hgtR[i % hgtR.length]!);
    }
    shuffle(hues, rng);
    shuffle(hgts, rng);
    const specs: ItemSpec[] = [];
    let id = 0;
    let sum = 0;
    for (let i = 0; i < lv.books; i++) {
      const hue = hues[i]!;
      let kind: 'book' | 'mag' | 'comic' = 'book';
      let hgt = hgts[i]!;
      let w: number;
      let model: string;
      if (i < plain) {
        const ws = config.kinds.book.w_u as number[];
        w = ws[Math.floor(rng() * ws.length)]!;
        model = `book_t${hue}_h${hgt}_w${w}`;
      } else if (i < plain + lv.mags) {
        kind = 'mag';
        hgt = config.kinds.mag.hgt.includes(hgt) ? hgt : nearest(hgt, hgtR);
        hgt = config.kinds.mag.hgt.includes(hgt) ? hgt : nearest(hgt, config.kinds.mag.hgt);
        w = config.kinds.mag.w_u as number;
        model = `mag_t${hue}_h${hgt}`;
      } else {
        kind = 'comic';
        hgt = config.kinds.comic.hgt.includes(hgt) ? hgt : nearest(hgt, hgtR);
        hgt = config.kinds.comic.hgt.includes(hgt) ? hgt : nearest(hgt, config.kinds.comic.hgt);
        w = config.kinds.comic.w_u as number;
        model = `comic_t${hue}_h${hgt}`;
      }
      const e = lib.entry(model);
      specs.push({ id: id++, kind, model, hue, hgt, w, box: e.collider_u ?? [w, e.height_u ?? 0, e.depth_u ?? 0] });
      sum += w;
    }
    for (const iid of itemIds) {
      const w = config.items.list.find((x) => x.id === iid)!.w_u;
      const e = lib.entry(`item_${iid}`);
      specs.push({ id: id++, kind: 'item', model: `item_${iid}`, hue: 0, hgt: 0, w, box: [e.w_u!, e.h_u!, e.depth_u!] });
      sum += w;
    }
    if (sum > limit) continue;
    return { level, tiers: lv.tiers, specs, slots: arrangeNeat(specs, lv.tiers, rng), sumW: sum };
  }
  throw new Error(`Не нашёл набор уровня ${level} в пределах fill_max`);
}

/** Аккуратно: по оттенку, затем по высоте; мелочи — между книгами; ярусы сверху вниз, слева направо. */
export function arrangeNeat(specs: ItemSpec[], tiers: number, rng: () => number): Map<number, ShelfSlot> {
  const books = specs.filter((s) => s.kind !== 'item').sort((a, b) => a.hue - b.hue || a.hgt - b.hgt);
  const items = specs.filter((s) => s.kind === 'item');
  const order = [...books];
  items.forEach((it, i) => order.splice(Math.min(order.length, Math.round(((i + 1) * order.length) / (items.length + 1))), 0, it));
  const cap = config.geometry.tier_cap_u;
  const total = order.reduce((s, x) => s + x.w, 0);
  const perTier = Math.min(cap, Math.ceil(total / tiers));
  const slots = new Map<number, ShelfSlot>();
  let tier = 0;
  let used = 0;
  const rows: ItemSpec[][] = Array.from({ length: tiers }, () => []);
  for (const s of order) {
    if (used + s.w > perTier && tier < tiers - 1) {
      tier++;
      used = 0;
    }
    rows[tier]!.push(s);
    used += s.w;
  }
  rows.forEach((row, ti) => {
    let x = -cap / 2;
    for (const s of row) {
      slots.set(s.id, { tier: ti, x: x + s.w / 2, back: rng() * 2.4 });
      x += s.w;
    }
  });
  return slots;
}

/** Предметы набора для физики без сцены (тесты, быстрый режим замера). */
export function toSimItems(set: DevSet): import('../physics/sim').SimItem[] {
  return set.specs.map((s) => {
    const slot = set.slots.get(s.id)!;
    return { id: s.id, box: s.box, isItem: s.kind === 'item', tier: slot.tier, x: slot.x };
  });
}
