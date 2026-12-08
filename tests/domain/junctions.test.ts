import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import vectors from './vectors.json';
import { cfg, levels, shelfFrom, type Vec } from './helpers';
import { allJunctionsOk, junctions } from '../../src/domain/junctions';
import { goalGauge } from '../../src/domain/gauge';
import { scoreGoal } from '../../src/domain/score';
import { mulberry32 } from '../../src/domain/rng';
import type { GoalCfg, Item, Shelf } from '../../src/domain/types';

interface JCase {
  name: string;
  goals: GoalCfg[];
  tiers: Vec[][];
  kinds?: string[][];
  expect: { junctions: [number, number, number, number, boolean][]; all_ok: boolean; scores: Record<string, number> };
}
const cases = (vectors as unknown as { junction_cases: JCase[] }).junction_cases;

describe('vectors.json — копия приложения B spec', () => {
  it('совпадает с JSON приложения B побайтно по значению', () => {
    const spec = readFileSync(new URL('../../docs/spec.md', import.meta.url), 'utf8');
    const tail = spec.slice(spec.indexOf('## Приложение B'));
    const block = /```json\n([\s\S]*?)\n```/.exec(tail)![1]!;
    expect(vectors).toEqual(JSON.parse(block));
  });
});

describe('приложение B: junction_cases', () => {
  it('19 случаев', () => expect(cases).toHaveLength(19));
  for (const c of cases) {
    it(c.name, () => {
      const shelf = shelfFrom(c.tiers, c.kinds);
      const got = junctions(shelf, c.goals, cfg).map((j) => [j.a[0], j.a[1], j.b[0], j.b[1], j.ok]);
      expect(got).toEqual(c.expect.junctions);
      expect(allJunctionsOk(junctions(shelf, c.goals, cfg))).toBe(c.expect.all_ok);
      for (const g of c.goals) {
        expect(Math.abs(scoreGoal(g, shelf, cfg).score - c.expect.scores[g.id]!)).toBeLessThanOrEqual(vectors.tolerance);
      }
    });
  }
});

/** Случайная полка: 1–4 яруса (бывают пустые), ранги с повторами, мелочи; иногда почти отсортированная. */
interface Rng {
  next(): number;
  int(lo: number, hi: number): number;
}
const makeRng = (seed: number): Rng => {
  const r = mulberry32(seed);
  return { next: r, int: (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)) };
};

function randomShelf(rng: Rng, sortBy: 'hue' | 'hgt' | null): Shelf {
  let id = 0;
  const nTiers = rng.int(1, 4);
  const tiers: Shelf = [];
  for (let t = 0; t < nTiers; t++) {
    const n = rng.next() < 0.2 ? 0 : rng.int(1, 7);
    const tier: Item[] = [];
    for (let i = 0; i < n; i++) {
      if (rng.next() < 0.15) tier.push({ id: id++, kind: 'item', hue: -1, hgt: -1, w: 30, ref: 'x' });
      else tier.push({ id: id++, kind: 'book', hue: rng.int(0, 5), hgt: rng.int(0, 4), w: 24 });
    }
    tiers.push(tier);
  }
  if (sortBy) {
    // почти отсортированная: сортировка по ключу во всей полке и один случайный обмен соседей
    const books = tiers.flat().filter((x) => x.kind !== 'item').sort((a, b) => a[sortBy] - b[sortBy]);
    if (books.length > 1 && rng.next() < 0.5) {
      const k = rng.int(0, books.length - 2);
      [books[k], books[k + 1]] = [books[k + 1]!, books[k]!];
    }
    let p = 0;
    for (const tier of tiers) for (let i = 0; i < tier.length; i++) if (tier[i]!.kind !== 'item') tier[i] = books[p++]!;
  }
  return tiers;
}

describe('свойство: все стыки цели верны ⇔ оценка 1 (color, height)', () => {
  const goals: GoalCfg[] = [];
  for (const id of ['color', 'height'] as const) for (const dir of ['asc', 'desc'] as const) for (const scope of ['all', 'tier'] as const) goals.push({ id, dir, scope });
  for (const goal of goals) {
    it(`${goal.id} ${goal.dir} ${goal.scope}: 3000 полок`, () => {
      const rng = makeRng(20261208);
      const key = goal.id === 'color' ? 'hue' : 'hgt';
      let both = 0;
      for (let n = 0; n < 3000; n++) {
        const shelf = randomShelf(rng, n % 2 ? key : null);
        if (goal.dir === 'desc' && n % 2) {
          for (const tier of shelf) tier.reverse();
          shelf.reverse();
        }
        const ok = allJunctionsOk(junctions(shelf, [goal], cfg));
        const one = Math.abs(scoreGoal(goal, shelf, cfg).score - 1) < 1e-12;
        expect(ok, JSON.stringify(shelf)).toBe(one);
        if (ok) both++;
      }
      expect(both).toBeGreaterThan(100); // свойство проверено и на «верных» полках, а не только на неверных
    });
  }
  it('двойная (color all + height tier): все стыки верны ⇔ обе оценки 1', () => {
    const rng = makeRng(8122026);
    const pair: GoalCfg[] = [{ id: 'color', dir: 'asc', scope: 'all' }, { id: 'height', dir: 'asc', scope: 'tier' }];
    for (let n = 0; n < 3000; n++) {
      const shelf = randomShelf(rng, n % 2 ? 'hue' : null);
      const ok = allJunctionsOk(junctions(shelf, pair, cfg));
      const ones = pair.every((g) => Math.abs(scoreGoal(g, shelf, cfg).score - 1) < 1e-12);
      expect(ok).toBe(ones);
    }
  });
});

describe('уют: cozy_steps_max из данных', () => {
  const shelf = shelfFrom([[[0, 0, 24], [1, 1, 24], [3, 1, 32]]]);
  it('порог 2: шаг 2 верен', () => expect(junctions(shelf, [{ id: 'cozy' }], cfg).map((j) => j.ok)).toEqual([true, true]));
  it('порог 1: шаг 2 неверен', () => {
    const c1 = { junction: { ...cfg.junction, cozy_steps_max: 1 } };
    expect(junctions(shelf, [{ id: 'cozy' }], c1).map((j) => j.ok)).toEqual([false, false]);
  });
});

describe('чип уюта: показ = min(1, cozy / порог ★★★)', () => {
  const cozyLevels = levels.filter((l) => l.goals.some((g) => g.id === 'cozy'));
  it('уровни с уютом есть', () => expect(cozyLevels.length).toBeGreaterThan(0));
  for (const lv of cozyLevels) {
    const top = lv.stars[2]!.cozy!;
    it(`ур. ${lv.id}: порог ★★★ ${top} → 100 %, засечки — доли порога`, () => {
      expect(goalGauge('cozy', top, lv.stars).value).toBe(1);
      expect(goalGauge('cozy', 0.95, lv.stars).value).toBe(1);
      expect(goalGauge('cozy', top / 2, lv.stars).value).toBeCloseTo(0.5, 12);
      const n = goalGauge('cozy', 0, lv.stars).notches;
      expect(n).toEqual(lv.stars.map((s) => s.cozy! / top));
      expect(n[2]).toBe(1);
    });
  }
  it('color и height не меняются', () => {
    const lv8 = levels[7]!;
    expect(goalGauge('color', 0.8, lv8.stars)).toEqual({ value: 0.8, notches: lv8.stars.map((s) => s.color) });
    expect(goalGauge('height', 0.5, lv8.stars).notches).toEqual(lv8.stars.map((s) => s.height).filter((v) => v !== undefined));
  });
});
