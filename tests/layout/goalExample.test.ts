// Ф3н: пример цели мини-корешками (spec «Цель словами и примером»).
import { describe, expect, it } from 'vitest';
import cfgJson from '../../config.json';
import catalog from '../../assets/models/catalog.json';
import { style } from '../../src/data/style';
import { bannerExample, bannerExampleK, chipExample, exampleSize, placeExample, spineModel, type Example, type ExampleLook } from '../../src/layout/goalExample';
import { allJunctionsOk, junctions } from '../../src/domain/junctions';
import { GOAL_BANNERS } from '../../src/domain/tutorial';
import type { DomainConfig, GoalCfg, LevelCfg, Shelf } from '../../src/domain/types';

const cfg = cfgJson as unknown as DomainConfig;
const levels = cfgJson.levels as unknown as LevelCfg[];
const models = (catalog as unknown as { models: Record<string, { thickness_u: number; height_u: number }> }).models;
const GX = style.ui.hud_v26.goal_example;
const ppu = style.geometry.px_per_u;
const look = (k: number): ExampleLook => ({ k, gap_px: GX.gap_px, size: (s) => [models[spineModel(s)]!.thickness_u * ppu, models[spineModel(s)]!.height_u * ppu] });

/** Пример как полка: мини-ярусы — ярусы. */
const asShelf = (ex: Example): Shelf => {
  let id = 0;
  return ex.map((row) => row.map(([hue, hgt]) => ({ id: id++, kind: 'book' as const, hue, hgt, w: 24 })));
};

describe('состав примера — таблица spec', () => {
  it('чип: цвет, высота, уют', () => {
    expect(chipExample({ id: 'color', dir: 'asc', scope: 'all' })).toEqual([[0, 2], [2, 2], [3, 2], [5, 2]]);
    expect(chipExample({ id: 'color', dir: 'desc', scope: 'all' })).toEqual([[5, 2], [3, 2], [2, 2], [0, 2]]);
    expect(chipExample({ id: 'height', dir: 'asc', scope: 'all' })).toEqual([[4, 0], [4, 1], [4, 3], [4, 4]]);
    expect(chipExample({ id: 'height', dir: 'desc', scope: 'all' })).toEqual([[4, 4], [4, 3], [4, 1], [4, 0]]);
    expect(chipExample({ id: 'height', dir: 'asc', scope: 'tier' })).toEqual([[0, 1], [0, 3], [5, 1], [5, 3]]);
    expect(chipExample({ id: 'height', dir: 'desc', scope: 'tier' })).toEqual([[0, 3], [0, 1], [5, 3], [5, 1]]);
    expect(chipExample({ id: 'cozy' })).toEqual([[1, 1], [2, 2], [2, 3], [3, 2]]);
  });
  it('баннер: tiers и shade_tier — два мини-яруса, остальные — один ряд', () => {
    expect(bannerExample('tiers', [{ id: 'color', dir: 'asc', scope: 'all' }])).toEqual([[[0, 2], [2, 2]], [[3, 2], [5, 2]]]);
    expect(bannerExample('shade_tier', [])).toEqual([[[0, 1], [0, 3]], [[5, 1], [5, 3]]]);
    expect(bannerExample('color_desc', [{ id: 'color', dir: 'desc', scope: 'all' }])).toEqual([[[5, 2], [3, 2], [2, 2], [0, 2]]]);
  });
  it('баннеры только на ур. 2–6 (на 1, 7 и 12 нет)', () => {
    expect(Object.keys(GOAL_BANNERS).map(Number)).toEqual([2, 3, 4, 5, 6]);
  });
});

describe('пример — верная расстановка: все его стыки горят', () => {
  for (const lv of levels) {
    it(`ур. ${lv.id}: пример каждой цели на чипе`, () => {
      for (const g of lv.goals) {
        const ex: Example = g.scope === 'tier' ? [chipExample(g).slice(0, 2), chipExample(g).slice(2)] : [chipExample(g)];
        expect(allJunctionsOk(junctions(asShelf(ex), [g], cfg)), JSON.stringify(g)).toBe(true);
      }
    });
  }
  for (const [lvId, b] of Object.entries(GOAL_BANNERS)) {
    it(`баннер ур. ${lvId} (${b.key}) по всем целям уровня`, () => {
      const goals = levels.find((l) => l.id === Number(lvId))!.goals as GoalCfg[];
      const ex = bannerExample(b.key, goals);
      expect(allJunctionsOk(junctions(asShelf(ex), goals, cfg))).toBe(true);
    });
  }
});

describe('место мини-корешков', () => {
  const chip = style.ui.size.chip;
  it('модели примеров есть в каталоге', () => {
    for (const lv of levels) for (const g of lv.goals) for (const s of chipExample(g)) expect(models[spineModel(s)], spineModel(s)).toBeDefined();
  });
  it('на чипе пример помещается между left_px и шкалой (bar_x_px), по высоте — в чип', () => {
    for (const lv of levels) {
      for (const g of lv.goals) {
        const [w, h] = exampleSize([chipExample(g)], look(GX.scale_k));
        expect(GX.left_px + w).toBeLessThanOrEqual(style.geometry.layouts.goal_chip_v26.bar_x_px);
        expect(h).toBeLessThanOrEqual(chip[1]);
      }
    }
  });
  it('низы корешков ряда на одной линии, шаг — ширина + gap, блок по середине cy', () => {
    const p = placeExample([[[0, 1], [0, 3]], [[5, 1], [5, 3]]], look(0.3), 10, 100, 2);
    expect(p).toHaveLength(4);
    expect(p[0]!.bottom).toBe(p[1]!.bottom);
    expect(p[2]!.bottom).toBe(p[3]!.bottom);
    expect(p[1]!.cx - p[0]!.cx).toBeCloseTo((24 * ppu * 0.3 + GX.gap_px) * 2, 9);
    const [, h] = exampleSize([[[0, 1], [0, 3]], [[5, 1], [5, 3]]], look(0.3));
    expect(p[3]!.bottom).toBeCloseTo(100 + h, 9); // zs 2: низ блока = cy + h·zs/2
  });
  it('баннер: пример крупнее чипа и не выше плашки', () => {
    const bh = style.geometry.layouts.goal_banner.size_px[1];
    for (const b of Object.values(GOAL_BANNERS)) {
      const lv = levels.find((l) => GOAL_BANNERS[l.id] === b)!;
      const ex = bannerExample(b.key, lv.goals as GoalCfg[]);
      const k = bannerExampleK(ex, look(GX.scale_k), chip[1], bh);
      expect(exampleSize(ex, look(k))[1]).toBeLessThanOrEqual(bh + 1e-9);
      if (ex.length === 1) expect(k).toBeGreaterThan(GX.scale_k);
    }
  });
});
