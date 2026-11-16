import { describe, expect, it } from 'vitest';
import vectors from './vectors.json';
import { cfg, shelfFrom, levels, families, type Vec } from './helpers';
import { evalLevel, isPassed, scoreGoal, starsFor } from '../../src/domain/score';
import { fitsTier, tierFree } from '../../src/domain/capacity';
import { skin } from '../../src/domain/skin';
import type { GoalCfg } from '../../src/domain/types';

describe('приложение B: 24 оценки', () => {
  expect(vectors.cases).toHaveLength(24);
  for (const c of vectors.cases) {
    it(c.name, () => {
      const shelf = shelfFrom(c.tiers as Vec[][], (c as { kinds?: string[][] }).kinds);
      for (const goal of c.goals as GoalCfg[]) {
        const got = scoreGoal(goal, shelf, cfg).score;
        expect(Math.abs(got - (c.expect as unknown as Record<string, number>)[goal.id]!)).toBeLessThanOrEqual(vectors.tolerance);
      }
    });
  }
  it('kinds на оценку не влияет: все предметы книгами дают то же', () => {
    for (const c of vectors.cases.filter((x) => (x as { kinds?: unknown }).kinds)) {
      const a = shelfFrom(c.tiers as Vec[][], (c as { kinds?: string[][] }).kinds);
      const b = shelfFrom(c.tiers as Vec[][]);
      for (const goal of c.goals as GoalCfg[]) expect(scoreGoal(goal, a, cfg).score).toBe(scoreGoal(goal, b, cfg).score);
    }
  });
});

describe('приложение B: 11 случаев ёмкости', () => {
  expect(vectors.capacity_cases).toHaveLength(11);
  for (const c of vectors.capacity_cases) {
    it(c.name, () => {
      const tier = shelfFrom([c.tier as Vec[]])[0]!;
      expect(tierFree(tier, cfg)).toBe(c.free);
      expect(fitsTier(tier, c.add_w, cfg)).toBe(c.fits);
    });
  }
});

describe('skin: 15 строк таблицы spec', () => {
  const expected = [
    'wood', 'wood_light', 'wood', 'wood_light', 'wood',
    'study_panels', 'study_graphite', 'study_panels', 'study_graphite', 'study_panels',
    'kids_rainbows', 'kids_unicorns', 'kids_rainbows', 'kids_unicorns', 'kids_rainbows',
  ];
  expected.forEach((e, i) => it(`ур. ${i + 1} → ${e}`, () => expect(skin(i + 1, levels, families)).toBe(e)));
});

describe('звёзды', () => {
  const lv8 = levels[7]!; // цвет ≥ .70 / .90 и высота .60 / .97 и .90
  it('границы порогов включительно', () => {
    expect(starsFor({ color: 0.7, height: 0 }, lv8.stars)).toBe(1);
    expect(starsFor({ color: 0.69999, height: 1 }, lv8.stars)).toBe(0);
    expect(starsFor({ color: 0.9, height: 0.6 }, lv8.stars)).toBe(2);
    expect(starsFor({ color: 0.9, height: 0.59 }, lv8.stars)).toBe(1);
    expect(starsFor({ color: 0.97, height: 0.9 }, lv8.stars)).toBe(3);
    expect(starsFor({ color: 0.97, height: 0.89 }, lv8.stars)).toBe(2);
  });
  it('звезда n требует предыдущих', () => {
    expect(starsFor({ color: 0.5, height: 1 }, [{ color: 0.6 }, { height: 0.1 }])).toBe(0);
  });
  it('evalLevel и pass_star', () => {
    const e = evalLevel(levels[0]!, shelfFrom([[[0, 0, 24], [2, 0, 24]]]), cfg);
    expect(e.stars).toBe(3);
    expect(isPassed(0, cfg)).toBe(false);
    expect(isPassed(1, cfg)).toBe(true);
  });
});

describe('scope tier: ярус без пар даёт 1', () => {
  it('пустая полка', () => expect(scoreGoal({ id: 'height', dir: 'asc', scope: 'tier' }, [[], []], cfg).score).toBe(1));
});
