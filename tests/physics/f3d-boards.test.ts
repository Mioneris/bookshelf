// Замер Ф3д (строка Ф2ж «кромки досок»): шесть тем, ур. 8–15, портрет/ландшафт одинаково, режим «падение», настоящий genSet.
// F3D_BOARDS=200 npx vitest run tests/physics/f3d-boards.test.ts --reporter=verbose — доля тел, ушедших сами и снятых страховкой B, выше края; без переменной пропускается и в check не входит.
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { makeDevSet, toSimItems } from '../../src/dev/devSet';
import { tierGeomFromData } from '../../src/physics/fall';
import { makeTrayWorld, runSet, type SetMetrics } from '../../src/physics/sim';
import type { CatalogEntry } from '../../src/scene/models/library';

const N = Number(process.env['F3D_BOARDS'] ?? 0);
const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = { entry: (name: string): CatalogEntry => cats[0]![name] ?? cats[1]![name]! };
type B = { min: [number, number, number]; max: [number, number, number] };
const boardOf = (theme: string): B => ((cats[0]![`shelf_board_${theme}`] ?? cats[0]!['shelf_board']) as unknown as { bounds_u: B }).bounds_u;
const THEMES = ['wood', 'wood_light', 'study_panels', 'study_graphite', 'kids_rainbows', 'kids_unicorns'];

describe.skipIf(!N)('кромки досок шести тем (Ф3д)', () => {
  it('таблица', async () => {
    const w = await makeTrayWorld();
    for (const theme of THEMES) {
      const b = boardOf(theme);
      const res: SetMetrics[] = [];
      for (let level = 8; level <= 15; level++) {
        for (let i = 0; i < N; i++) {
          const seed = 7000 + i;
          const set = makeDevSet(lib, level, seed);
          res.push(await runSet(toSimItems(set), seed, { world: w, mode: 'fall', geom: tierGeomFromData(set.tiers, b) }));
        }
      }
      const bodies = res.reduce((s, r) => s + r.bodies, 0);
      const self = res.reduce((s, r) => s + r.self, 0);
      const ins = res.reduce((s, r) => s + r.insuredB, 0);
      const above = res.filter((r) => r.anyAboveRim).length;
      console.log(`MEASURE ${theme.padEnd(15)} z_max ${b.max[2].toFixed(2)} наборов ${res.length} тел ${bodies} | сами ${((100 * self) / bodies).toFixed(2)}% страховка B ${((100 * ins) / bodies).toFixed(2)}% | выше края ${((100 * above) / res.length).toFixed(1)}%`);
    }
    w.dispose();
  }, 3_600_000);
});
