// Партия на живом Rapier: Match (домен) + лоток (физика) на настоящем genSet.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildSpecs } from '../../src/app/specs';
import { config } from '../../src/data/config';
import { Match } from '../../src/domain/match';
import { makeTrayWorld, scheduleShake } from '../../src/physics/sim';
import type { BodySpec } from '../../src/physics/tray';
import type { CatalogEntry } from '../../src/scene/models/library';

const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = { entry: (name: string): CatalogEntry => cats[0]![name] ?? cats[1]![name]! };

describe('встряска партии на живом Rapier', () => {
  it('после встряски в лотке ровно столько тел, сколько было предметов (ур. 1, 5, 9, 13, 15)', async () => {
    const w = await makeTrayWorld();
    for (const level of [1, 5, 9, 13, 15]) {
      for (const seed of [11, 12]) {
        const m = new Match({ domain: config, levels: config.levels });
        m.startLevel(level, seed, seed + 1);
        const specs = buildSpecs(lib, m.allItems());
        const slots = m.slots();
        expect(m.shake()).toBe(true);
        expect(m.shake()).toBe(false);
        w.clear();
        scheduleShake(w, specs.map((s) => ({ id: s.id, box: s.box, isItem: s.kind === 'item', tier: slots.get(s.id)!.tier, x: slots.get(s.id)!.x })), m.orderSeed);
        w.advance(0);
        while (w.clockMs < config.shake.fall_ms) w.step();
        w.flushPending();
        w.step();
        expect(w.bodies.size, `ур. ${level}`).toBe(specs.length);
        expect(m.trayIds.length).toBe(specs.length);
        expect(new Set(m.trayIds)).toEqual(new Set([...w.bodies.keys()]));
      }
    }
    w.dispose();
  }, 120000);

  it('«Ещё раз»: куча из снимка, тот же набор, ярусы пусты, оценка как сразу после встряски', async () => {
    const w = await makeTrayWorld();
    const m = new Match({ domain: config, levels: config.levels });
    m.startLevel(8, 5, 6);
    const specs = buildSpecs(lib, m.allItems());
    const bodySpecs = new Map<number, BodySpec>(specs.map((s) => [s.id, { id: s.id, box: s.box, isItem: s.kind === 'item' }]));
    const slots = m.slots();
    m.shake();
    scheduleShake(w, specs.map((s) => ({ ...bodySpecs.get(s.id)!, tier: slots.get(s.id)!.tier, x: slots.get(s.id)!.x })), m.orderSeed);
    while (w.clockMs < config.tray.freeze_ms + 500 && (w.settledAtMs === null || w.pendingCount > 0)) w.step();
    m.released();
    m.settled();
    const snap = w.snapshot();
    const evalAfterShake = m.evaluate();
    const ids = [...m.trayIds];
    // игрок расставляет несколько предметов и жмёт «Ещё раз»
    for (const id of ids.slice(0, 4)) {
      m.grab(id);
      w.remove(id);
      m.drop(0, 0);
    }
    m.again();
    w.restore(snap, bodySpecs);
    expect([...m.trayIds].sort((a, b) => a - b)).toEqual([...ids].sort((a, b) => a - b));
    expect(m.shelf.every((r) => r.length === 0)).toBe(true);
    expect(m.setSeed).toBe(5);
    expect(m.evaluate()).toEqual(evalAfterShake);
    expect(w.bodies.size).toBe(specs.length);
    expect(w.sleepingCount()).toBe(specs.length);
    w.dispose();
  }, 60000);
});
