// Замер кучи на настоящем genSet: MEASURE_HEAP=<наборов на уровень> npx vitest run tests/physics/heap-measure.test.ts
// Без переменной окружения пропускается (в check не входит). Результат — таблица в консоль.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeDevSet, toSimItems } from '../../src/dev/devSet';
import { hashSeed } from '../../src/domain/rng';
import { makeTrayWorld, runSet } from '../../src/physics/sim';
import type { CatalogEntry } from '../../src/scene/models/library';

const N = Number(process.env['MEASURE_HEAP'] ?? 0);
const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = { entry: (name: string): CatalogEntry => cats[0]![name] ?? cats[1]![name]! };
const pct = (a: number[], p: number): number => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]!;

describe.skipIf(!N)('замер кучи (R-14)', () => {
  for (const level of (process.env['MEASURE_LEVELS'] ?? '1,2,3,4,5,6,7,8,9,10,11,12,13,14,15').split(',').map(Number)) {
    it(`ур. ${level}: ${N} наборов`, async () => {
      const w = await makeTrayWorld();
      let above = 0;
      let frozen = 0;
      let ins = 0;
      let insSets = 0;
      const settle: number[] = [];
      const over: number[] = [];
      for (let s = 0; s < N; s++) {
        const seed = hashSeed(s, 31337);
        const m = await runSet(toSimItems(makeDevSet(lib, level, seed)), seed, w);
        if (m.anyAboveRim) above++;
        if (m.frozen) frozen++;
        ins += m.insurance;
        if (m.insurance > 0) insSets++;
        settle.push(m.settleMs);
        over.push(m.overflowPx);
      }
      w.dispose();
      console.log(
        `MEASURE ур.${level} n=${N}: выше края ${((100 * above) / N).toFixed(1)}%, сон медиана ${(pct(settle, 0.5) / 1000).toFixed(2)} с, p99 ${(pct(settle, 0.99) / 1000).toFixed(2)} с, заморожено ${frozen}, страховка (возвратов тела) ${ins} на ${N} наборов, наборов с возвратом ${insSets} (${((100 * insSets) / N).toFixed(1)}%), перелив p99 ${pct(over, 0.99).toFixed(1)} px`,
      );
      expect(N).toBeGreaterThan(0);
    }, 900000);
  }
});
