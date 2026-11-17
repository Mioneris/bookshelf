import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeDevSet, toSimItems } from '../../src/dev/devSet';
import { hashSeed } from '../../src/domain/rng';
import { makeTrayWorld, runSet } from '../../src/physics/sim';
import type { ContactEvent } from '../../src/physics/tray';
import type { CatalogEntry } from '../../src/scene/models/library';

const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = { entry: (name: string): CatalogEntry => cats[0]![name] ?? cats[1]![name]! };

describe('события контакта Rapier (звук кучи)', () => {
  it('выдают скорости по нормали и не меняют динамику', async () => {
    const seed = hashSeed(3, 31337);
    const items = toSimItems(makeDevSet(lib, 8, seed));
    const plain = await makeTrayWorld();
    const a = await runSet(items, seed, plain);
    const withSink = await makeTrayWorld();
    const events: ContactEvent[] = [];
    withSink.setContactSink((e) => events.push(e));
    const b = await runSet(items, seed, withSink);
    expect(b.settleMs).toBe(a.settleMs);
    expect(b.overflowU).toBeCloseTo(a.overflowU, 9);
    expect(events.length).toBeGreaterThan(items.length / 2);
    const ids = new Set(items.map((i) => i.id));
    for (const e of events) {
      expect(ids.has(e.body)).toBe(true);
      expect(Number.isFinite(e.speedMps)).toBe(true);
      expect(e.speedMps).toBeGreaterThanOrEqual(0);
      expect(e.speedMps).toBeLessThan(30);
    }
    expect(Math.max(...events.map((e) => e.speedMps))).toBeGreaterThan(1);
    plain.dispose();
    withSink.dispose();
  });
});
