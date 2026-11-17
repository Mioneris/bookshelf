// Замер Ф2ж (R-11): портрет, режим «падение», настоящий genSet. FALL_MEASURE=200 npx vitest run tests/physics/fall-measure.test.ts --reporter=verbose
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { config } from '../../src/data/config';
import { style } from '../../src/data/style';
import { makeDevSet, toSimItems } from '../../src/dev/devSet';
import { tierGeomFromData } from '../../src/physics/fall';
import { makeTrayWorld, runSet, type SetMetrics } from '../../src/physics/sim';
import type { CatalogEntry } from '../../src/scene/models/library';

const N = Number(process.env['FALL_MEASURE'] ?? 0);
const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = { entry: (name: string): CatalogEntry => cats[0]![name] ?? cats[1]![name]! };
const board = (cats[0]!['shelf_board'] as unknown as { bounds_u: { min: [number, number, number]; max: [number, number, number] } }).bounds_u;
const q = (a: number[], p: number): number => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))] ?? 0;
const GROUPS: [string, number[]][] = [['1–3', [1, 2, 3]], ['4–7', [4, 5, 6, 7]], ['8–11', [8, 9, 10, 11]], ['12–15', [12, 13, 14, 15]]];

describe.skipIf(!N)('замер Ф2ж', () => {
  it('таблица R-11', async () => {
    const w = await makeTrayWorld();
    const mode = (process.env['FALL_MODE'] ?? 'fall') as 'fall' | 'rule_b';
    for (const [name, levels] of GROUPS) {
      const res: SetMetrics[] = [];
      for (const level of levels) {
        for (let i = 0; i < N; i++) {
          const seed = 1000 + i;
          const set = makeDevSet(lib, level, seed);
          res.push(await runSet(toSimItems(set), seed, { world: w, mode, geom: tierGeomFromData(set.tiers, board) }));
        }
      }
      const bodies = res.reduce((s, r) => s + r.bodies, 0);
      const self = res.reduce((s, r) => s + r.self, 0);
      const ins = res.reduce((s, r) => s + r.insuredB, 0);
      const above = res.filter((r) => r.anyAboveRim).length;
      const deep = res.filter((r) => r.overflowPx > 59).length;
      const dyn = Math.max(...res.map((r) => r.maxDynamic));
      console.log(
        `MEASURE ур.${name} наборов ${res.length} | сами ${((100 * self) / bodies).toFixed(1)}% B ${((100 * ins) / bodies).toFixed(1)}% | выше края ${((100 * above) / res.length).toFixed(1)}% глубже59 ${((100 * deep) / res.length).toFixed(2)}% | сон p50 ${q(res.map((r) => r.settleMs), 0.5).toFixed(0)} p99 ${q(res.map((r) => r.settleMs), 0.99).toFixed(0)} мс, заморожено ${res.filter((r) => r.frozen).length} | последний ушёл p50 ${q(res.map((r) => r.lastLeftMs ?? 0), 0.5).toFixed(0)} p90 ${q(res.map((r) => r.lastLeftMs ?? 0), 0.9).toFixed(0)} | шаг ярусов avg ${(res.reduce((s, r) => s + r.tierStepMsAvg, 0) / res.length).toFixed(3)} p95 ${q(res.map((r) => r.tierStepMsP95), 0.5).toFixed(3)} мс | страх.ящика ${res.reduce((s, r) => s + r.insurance, 0)} | макс. не спящих ${dyn} | шаг ящика avg ${(res.reduce((s, r) => s + r.stepMsAvg, 0) / res.length).toFixed(3)} p95 ${q(res.map((r) => r.stepMsP95), 0.5).toFixed(3)} мс`,
      );
    }
    void config;
    void style;
    w.dispose();
  }, 3_600_000);
});
