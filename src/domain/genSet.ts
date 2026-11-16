import { setLimit } from './capacity';
import { hashSeed, mulberry32, shuffle, spreadRanks } from './rng';
import type { DomainConfig, Item, LevelCfg } from './types';

const EPS = 1e-9;

export interface GenSet {
  level: number;
  setSeed: number;
  /** книги, журналы и комиксы: id 0..books−1 */
  books: Item[];
  /** мелочи: id books..books+items−1 */
  trinkets: Item[];
}

const nearest = (rank: number, ranks: number[]): number => ranks.reduce((b, r) => (Math.abs(r - rank) < Math.abs(b - rank) ? r : b), ranks[0]!);

/**
 * Набор уровня. Детерминирован по (level, setSeed). Состав — config.json → levels[n].
 * Тонкие заменяют книги (оттенок остаётся от замещённой, места — по seed); высота тонкого —
 * допустимый ранг вида, ближайший из рангов уровня. Σw ≤ fill_max × tiers × tier_cap_u;
 * на aligned-уровнях группа оттенка помещается в ярус.
 */
export function genSet(level: LevelCfg, setSeed: number, cfg: DomainConfig): GenSet {
  const g = cfg.geometry;
  const rng = mulberry32(hashSeed(setSeed, level.id));
  const n = level.books;
  const hueR = spreadRanks(level.hues, g.hue_ranks - 1);
  const hgtR = spreadRanks(level.hgt, g.height_classes - 1);
  const limit = setLimit(level.tiers, cfg);
  const trinketIds = shuffle(
    cfg.items.list.map((x) => x),
    rng,
  ).slice(0, level.items);
  const trinketSum = trinketIds.reduce((s, t) => s + t.w_u, 0);
  const bookW = cfg.kinds.book.w_u as number[];

  const thinKind = (hgt: number, k: 'mag' | 'comic'): number => {
    const allowed = cfg.kinds[k].hgt;
    const inLevel = hgtR.filter((r) => allowed.includes(r));
    return nearest(hgt, inLevel.length ? inLevel : allowed);
  };

  for (let attempt = 0; attempt < 300; attempt++) {
    const hues: number[] = [];
    const hgts: number[] = [];
    for (let i = 0; i < n; i++) {
      hues.push(hueR[i % hueR.length]!);
      hgts.push(hgtR[i % hgtR.length]!);
    }
    shuffle(hues, rng);
    shuffle(hgts, rng);
    const kinds: ('book' | 'mag' | 'comic')[] = Array.from({ length: n }, () => 'book');
    const slots = shuffle(
      Array.from({ length: n }, (_, i) => i),
      rng,
    );
    for (let i = 0; i < level.mags; i++) kinds[slots[i]!] = 'mag';
    for (let i = 0; i < level.comics; i++) kinds[slots[level.mags + i]!] = 'comic';

    const books: Item[] = [];
    let sum = trinketSum;
    for (let i = 0; i < n; i++) {
      const kind = kinds[i]!;
      let hgt = hgts[i]!;
      let w: number;
      if (kind === 'book') {
        w = bookW[Math.floor(rng() * bookW.length)]!;
      } else {
        hgt = thinKind(hgt, kind);
        w = cfg.kinds[kind].w_u as number;
      }
      sum += w;
      books.push({ id: i, kind, hue: hues[i]!, hgt, w });
    }
    if (sum > limit + EPS) continue;
    if (level.aligned) {
      const byHue = new Map<number, number>();
      for (const b of books) byHue.set(b.hue, (byHue.get(b.hue) ?? 0) + b.w);
      if ([...byHue.values()].some((v) => v > g.tier_cap_u + EPS)) continue;
    }
    const trinkets: Item[] = trinketIds.map((t, i) => ({ id: n + i, kind: 'item', hue: -1, hgt: -1, w: t.w_u, ref: t.id }));
    return { level: level.id, setSeed, books, trinkets };
  }
  throw new Error(`genSet: уровень ${level.id} не уложился в fill_max за 300 попыток`);
}
