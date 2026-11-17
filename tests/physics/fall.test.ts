import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeDevSet, toSimItems } from '../../src/dev/devSet';
import { tierGeomFromData } from '../../src/physics/fall';
import { makeTrayWorld, runSet } from '../../src/physics/sim';
import type { CatalogEntry } from '../../src/scene/models/library';

const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = {
  entry(name: string): CatalogEntry {
    const e = cats[0]![name] ?? cats[1]![name];
    if (!e) throw new Error(name);
    return e;
  },
};
const board = (cats[0]!['shelf_board'] as unknown as { bounds_u: { min: [number, number, number]; max: [number, number, number] } }).bounds_u;

describe('падение с ярусов (Ф2ж)', () => {
  it('набор ур. 10: все тела в ящике, часть вышла сама, число тел не потеряно', async () => {
    const w = await makeTrayWorld();
    for (const seed of [1, 2]) {
      const set = makeDevSet(lib, 10, seed);
      const items = toSimItems(set);
      const m = await runSet(items, seed, { world: w, mode: 'fall', geom: tierGeomFromData(set.tiers, board) });
      expect(m.bodies).toBe(set.specs.length);
      expect(m.self + m.insuredB).toBe(set.specs.length);
      expect(m.self).toBeGreaterThan(0);
      expect(Number.isFinite(m.overflowU)).toBe(true);
    }
    w.dispose();
  }, 120000);

  it('ярус без встряски не шагает', async () => {
    const { makeFallSession } = await import('../../src/physics/fall');
    const w = await makeTrayWorld();
    const set = makeDevSet(lib, 4, 3);
    const f = await makeFallSession(w, tierGeomFromData(set.tiers, board));
    f.place(toSimItems(set).map((i) => ({ id: i.id, box: i.box, isItem: i.isItem, tier: i.tier, x: i.x, back: i.back ?? 0 })));
    const before = f.tiers.poses();
    for (let i = 0; i < 30; i++) f.step();
    expect(f.tiers.steps).toBe(0);
    expect(f.tiers.poses()).toEqual(before);
    f.dispose();
    w.dispose();
  }, 30000);

  it('страховка B: тело, не ушедшее с яруса к fall_ms, снимается и выпускается в ящик; ушедшие не трогаются', async () => {
    const { makeFallSession } = await import('../../src/physics/fall');
    const { config } = await import('../../src/data/config');
    const w = await makeTrayWorld();
    const set = makeDevSet(lib, 4, 5);
    const items = toSimItems(set).map((i) => ({ id: i.id, box: i.box, isItem: i.isItem, tier: i.tier, x: i.x, back: i.back ?? 0 }));
    const f = await makeFallSession(w, tierGeomFromData(set.tiers, board));
    f.place(items);
    w.beginShake();
    f.begin();
    // без качки (смещение стеллажа не задаётся) тела стоят: к fall_ms все «застряли»
    f.tiers.clockMs = config.shake.fall_ms - 1000 / config.physics.hz;
    f.tiers.setShelfOffset(0, 0, 0);
    f.tiers.step();
    expect(f.tiers.stuck().length).toBe(items.length);
    f.step();
    expect(f.stats.insured).toBe(items.length);
    expect(f.stats.self).toBe(0);
    expect(f.tiersEmpty).toBe(true);
    expect(w.pendingCount).toBe(items.length); // правило B: ждут выпуска по tray.release
    f.dispose();
    w.dispose();
  }, 30000);
});
