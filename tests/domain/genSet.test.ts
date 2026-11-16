import { describe, expect, it } from 'vitest';
import { cfg, levels } from './helpers';
import { genSet } from '../../src/domain/genSet';
import { hashSeed, spreadRanks } from '../../src/domain/rng';
import { neatShelf, referenceShelf, hintSlots } from '../../src/domain/arrange';
import { evalLevel } from '../../src/domain/score';
import { setLimit, tierUsed } from '../../src/domain/capacity';

const N = 200;

describe('genSet', () => {
  it('детерминирован', () => {
    for (const lv of levels) expect(genSet(lv, 12345, cfg)).toEqual(genSet(lv, 12345, cfg));
  });
  it('другой seed — другой набор', () => {
    const a = JSON.stringify(genSet(levels[11]!, 1, cfg));
    expect(Array.from({ length: 5 }, (_, i) => JSON.stringify(genSet(levels[11]!, i + 2, cfg))).some((b) => b !== a)).toBe(true);
  });

  for (const lv of levels) {
    it(`ур. ${lv.id}: инварианты на ${N} наборах`, () => {
      const hueR = spreadRanks(lv.hues, cfg.geometry.hue_ranks - 1);
      const hgtR = spreadRanks(lv.hgt, cfg.geometry.height_classes - 1);
      for (let s = 0; s < N; s++) {
        const seed = hashSeed(s, 99);
        const set = genSet(lv, seed, cfg);
        expect(set.books).toHaveLength(lv.books);
        expect(set.books.filter((b) => b.kind === 'mag')).toHaveLength(lv.mags);
        expect(set.books.filter((b) => b.kind === 'comic')).toHaveLength(lv.comics);
        expect(set.trinkets).toHaveLength(lv.items);
        expect(new Set(set.trinkets.map((t) => t.ref)).size).toBe(lv.items);
        expect(new Set(set.books.map((b) => b.hue))).toEqual(new Set(hueR));
        for (const b of set.books) {
          expect(hueR).toContain(b.hue);
          expect(hgtR).toContain(b.hgt);
          const kc = cfg.kinds[b.kind as 'book' | 'mag' | 'comic'];
          expect(kc.hgt).toContain(b.hgt);
          expect(Array.isArray(kc.w_u) ? kc.w_u : [kc.w_u]).toContain(b.w);
        }
        const all = [...set.books, ...set.trinkets];
        expect(new Set(all.map((x) => x.id)).size).toBe(all.length);
        const sum = all.reduce((a, x) => a + x.w, 0);
        expect(sum).toBeLessThanOrEqual(setLimit(lv.tiers, cfg) + 1e-9);
        if (lv.aligned) {
          expect(new Set(set.books.map((b) => b.hue)).size).toBe(lv.tiers);
          for (const h of hueR) {
            const g = set.books.filter((b) => b.hue === h).reduce((a, b) => a + b.w, 0);
            expect(g).toBeLessThanOrEqual(cfg.geometry.tier_cap_u);
          }
        }
        if (s < 40) {
          const shelf = neatShelf(set, lv.tiers, cfg);
          expect(shelf).toHaveLength(lv.tiers);
          expect(shelf.flat().map((x) => x.id).sort((a, b) => a - b)).toEqual(all.map((x) => x.id));
          for (const t of shelf) expect(tierUsed(t)).toBeLessThanOrEqual(cfg.geometry.tier_cap_u);
        }
      }
    });
  }
});

describe('эталон и подсказка', () => {
  for (const lv of levels) {
    it(`ур. ${lv.id}: эталон даёт ★★★ (40 наборов)`, () => {
      for (let s = 0; s < 40; s++) {
        const set = genSet(lv, hashSeed(s, 7), cfg);
        const ref = referenceShelf(lv, set.books, cfg, s);
        for (const t of ref) expect(tierUsed(t)).toBeLessThanOrEqual(cfg.geometry.tier_cap_u);
        expect(ref.flat()).toHaveLength(lv.books);
        expect(evalLevel(lv, ref, cfg).stars).toBe(3);
      }
    });
  }
  it('подсказка: charges слотов в порядке чтения эталона', () => {
    const lv = levels[7]!;
    const set = genSet(lv, 5, cfg);
    const ref = referenceShelf(lv, set.books, cfg, 5);
    const tray = new Set(set.books.map((b) => b.id));
    const h = hintSlots(ref, tray, cfg.hint.charges);
    expect(h).toHaveLength(cfg.hint.charges);
    expect(h[0]).toEqual({ itemId: ref[0]![0]!.id, tier: 0, index: 0 });
    expect(hintSlots(ref, new Set([ref[1]![2]!.id]), 5)).toEqual([{ itemId: ref[1]![2]!.id, tier: 1, index: 2 }]);
  });
});
