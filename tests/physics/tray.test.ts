import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data/config';
import { makeDevSet, toSimItems } from '../../src/dev/devSet';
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

describe('лоток на Rapier', () => {
  it('набор ур. 15 (16 предметов, 3 мелочи): тела внутри, куча замирает не позже freeze_ms', async () => {
    for (const seed of [1, 2, 3]) {
      const set = makeDevSet(lib, 15, seed);
      const m = await runSet(toSimItems(set), seed);
      expect(m.bodies).toBe(set.specs.length);
      expect(m.settleMs).toBeLessThanOrEqual(config.tray.freeze_ms + 1);
      expect(Number.isFinite(m.overflowU)).toBe(true);
    }
  }, 60000);

  it('сон и снимок: восстановление — спящими, поза та же', async () => {
    const set = makeDevSet(lib, 8, 7);
    const items = toSimItems(set);
    const w = await makeTrayWorld();
    await runSet(items, 7, w);
    const snap = w.snapshot();
    w.clear();
    w.restore(snap, new Map(items.map((i) => [i.id, i])));
    expect(w.sleepingCount()).toBe(snap.length);
    const again = w.poses();
    for (const a of again) {
      const s = snap.find((x) => x.id === a.id)!;
      expect(Math.hypot(a.p[0] - s.p[0], a.p[1] - s.p[1], a.p[2] - s.p[2])).toBeLessThan(1e-3);
    }
    w.dispose();
  }, 30000);

  it('луч берёт первое тело ящика, стенки не берёт', async () => {
    const set = makeDevSet(lib, 4, 3);
    const items = toSimItems(set);
    const w = await makeTrayWorld();
    await runSet(items, 3, w);
    const p = w.poses()[0]!;
    const id = w.pick([p.p[0], p.p[1], 500], [0, 0, -1]);
    expect(id).not.toBeNull();
    expect(w.pick([0, 100, 500], [1, 0, 0])).toBeNull();
    w.dispose();
  }, 30000);

  it('страховка возвращает тело, упавшее ниже пола', async () => {
    const w = await makeTrayWorld();
    const set = makeDevSet(lib, 1, 1);
    const items = toSimItems(set);
    await runSet(items, 1, w);
    const { body } = [...w.bodies.values()][0]!;
    body.setTranslation({ x: 0, y: -50, z: 0.1 }, true);
    w.step();
    expect(w.stats.insuranceCount).toBeGreaterThan(0);
    w.dispose();
  }, 30000);
});
