// Замер Ф3д: перелив кучи по уровням 12–15, режим «падение», настоящий genSet.
// F3D_SETS=200 npx vitest run tests/physics/f3d-overflow.test.ts --reporter=verbose — пишет release/f3d/overflow.json (перелив каждого набора, u).
// Без переменной пропускается и в check не входит.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { makeDevSet, toSimItems } from '../../src/dev/devSet';
import { tierGeomFromData } from '../../src/physics/fall';
import { makeTrayWorld, runSet } from '../../src/physics/sim';
import type { CatalogEntry } from '../../src/scene/models/library';

const N = Number(process.env['F3D_SETS'] ?? 0);
const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = { entry: (name: string): CatalogEntry => cats[0]![name] ?? cats[1]![name]! };
const board = (cats[0]!['shelf_board'] as unknown as { bounds_u: { min: [number, number, number]; max: [number, number, number] } }).bounds_u;

describe.skipIf(!N)('замер перелива Ф3д', () => {
  it('ур. 12–15', async () => {
    const w = await makeTrayWorld();
    const out: Record<string, number[]> = {};
    for (const level of [12, 13, 14, 15]) {
      out[level] = [];
      for (let i = 0; i < N; i++) {
        const seed = 5000 + i;
        const set = makeDevSet(lib, level, seed);
        const m = await runSet(toSimItems(set), seed, { world: w, mode: 'fall', geom: tierGeomFromData(set.tiers, board) });
        out[level]!.push(m.overflowU);
      }
    }
    w.dispose();
    mkdirSync('release/f3d', { recursive: true });
    writeFileSync('release/f3d/overflow.json', JSON.stringify(out));
  }, 3_600_000);
});
