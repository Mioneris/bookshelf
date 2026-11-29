// Замер перекрытий кучи (Ф3ж, Ф3е-1): OVERLAP_MEASURE=<наборов на уровень> npx vitest run tests/physics/overlap-measure.test.ts --reporter=verbose
// Без переменной окружения пропускается (в check не входит). Числа физики не меняются: только цифры в отчёт.
// Для пар тел ящика: проникновение глубже 1 u (контакты Rapier, contactDist < 0). Конец — после shake.fall_ms + freeze_ms (или сна всех).
// Классы: «выпуск» — перекрытие впервые замечено не позже 2 шагов после появления более позднего тела в ящике (тело возникло внутри другого);
// «пролёт» — позже (тела сошлись уже в движении: туннелирование или вдавливание).
import { readFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { config } from '../../src/data/config';
import { makeDevSet, toSimItems } from '../../src/dev/devSet';
import { hashSeed } from '../../src/domain/rng';
import { makeFallSession, tierGeomFromData } from '../../src/physics/fall';
import { makeTrayWorld, scheduleShake, type FallMode } from '../../src/physics/sim';
import type { TrayWorld } from '../../src/physics/tray';
import type { CatalogEntry } from '../../src/scene/models/library';

const N = Number(process.env['OVERLAP_MEASURE'] ?? 0);
const LEVELS = (process.env['OVERLAP_LEVELS'] ?? '8,9,10,11,12,13,14,15').split(',').map(Number);
const DEPTH_MIN_U = 1;
const cats = ['catalog', 'ui_catalog'].map((n) => JSON.parse(readFileSync(`assets/models/${n}.json`, 'utf8')).models as Record<string, CatalogEntry>);
const lib = { entry: (name: string): CatalogEntry => cats[0]![name] ?? cats[1]![name]! };
const board = (cats[0]!['shelf_board'] as unknown as { bounds_u: { min: [number, number, number]; max: [number, number, number] } }).bounds_u;

interface Hit { depthU: number; kind: 'spawn' | 'flight'; final: boolean }

/** Пары тел ящика с проникновением глубже DEPTH_MIN_U: id пары → глубина, u. */
function overlaps(w: TrayWorld, m: number, ids: number[], out: Map<string, number>): void {
  const bodies = ids.map((id) => ({ id, b: w.bodies.get(id)!.body, r: Math.hypot(...w.bodies.get(id)!.spec.box) / 2 }));
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i]!;
    const pa = a.b.translation();
    for (let j = i + 1; j < bodies.length; j++) {
      const c = bodies[j]!;
      const pc = c.b.translation();
      if (Math.hypot(pa.x - pc.x, pa.y - pc.y, pa.z - pc.z) / m > a.r + c.r) continue;
      w.world.contactPair(a.b.collider(0), c.b.collider(0), (mf) => {
        let worst = 0;
        for (let k = 0; k < mf.numContacts(); k++) worst = Math.min(worst, mf.contactDist(k) / m);
        if (-worst > DEPTH_MIN_U) out.set(`${a.id}-${c.id}`, Math.max(out.get(`${a.id}-${c.id}`) ?? 0, -worst));
      });
    }
  }
}

async function runOne(w: TrayWorld, level: number, seed: number, mode: FallMode): Promise<{ hits: Hit[]; pairsFinal: number; maxFinal: number }> {
  const set = makeDevSet(lib, level, seed);
  const items = toSimItems(set);
  w.clear();
  const fall = mode === 'fall' ? await makeFallSession(w, tierGeomFromData(set.tiers, board)) : null;
  if (fall) {
    w.seed(hashSeed(seed, 99));
    w.beginShake();
    fall.place(items.map((i) => ({ id: i.id, box: i.box, isItem: i.isItem, tier: i.tier, x: i.x, back: i.back ?? 0 })));
    fall.begin();
  } else scheduleShake(w, items, seed);
  const m = (w as unknown as { m: number }).m;
  const born = new Map<number, number>();
  const seen = new Map<string, Hit>();
  let step = 0;
  const maxMs = config.shake.fall_ms + config.tray.freeze_ms;
  while (w.clockMs < maxMs && (w.settledAtMs === null || w.pendingCount > 0 || (fall !== null && fall.active))) {
    fall?.step();
    w.step();
    step++;
    const ids = [...w.bodies.keys()];
    for (const id of ids) if (!born.has(id)) born.set(id, step);
    if (ids.length < 2) continue;
    const cur = new Map<string, number>();
    overlaps(w, m, ids, cur);
    for (const [key, depth] of cur) {
      const [a, b] = key.split('-').map(Number) as [number, number];
      const h = seen.get(key);
      if (h) { h.depthU = Math.max(h.depthU, depth); continue; }
      const birth = Math.max(born.get(a)!, born.get(b)!);
      seen.set(key, { depthU: depth, kind: step - birth <= 2 ? 'spawn' : 'flight', final: false });
    }
  }
  const fin = new Map<string, number>();
  overlaps(w, m, [...w.bodies.keys()], fin);
  for (const key of fin.keys()) { const h = seen.get(key); if (h) h.final = true; }
  fall?.dispose();
  return { hits: [...seen.values()], pairsFinal: fin.size, maxFinal: Math.max(0, ...fin.values()) };
}

describe.skipIf(!N)('замер перекрытий кучи (Ф3е-1)', () => {
  for (const mode of ['fall', 'rule_b'] as FallMode[]) {
    it(`режим выпуска ${mode}: ${N} наборов на уровень`, async () => {
      const w = await makeTrayWorld();
      let sets = 0, withFinal = 0, withAny = 0, pairsFinal = 0, maxFinal = 0, maxAny = 0, spawnSets = 0, flightSets = 0, spawnPairs = 0, flightPairs = 0;
      for (const level of LEVELS) for (let i = 0; i < N; i++) {
        const r = await runOne(w, level, hashSeed(i, 7000 + level), mode);
        sets++;
        if (r.pairsFinal) withFinal++;
        if (r.hits.length) withAny++;
        pairsFinal += r.pairsFinal;
        maxFinal = Math.max(maxFinal, r.maxFinal);
        maxAny = Math.max(maxAny, ...r.hits.map((h) => h.depthU), 0);
        const sp = r.hits.filter((h) => h.kind === 'spawn'), fl = r.hits.filter((h) => h.kind === 'flight');
        if (sp.length) spawnSets++;
        if (fl.length) flightSets++;
        spawnPairs += sp.length;
        flightPairs += fl.length;
      }
      w.dispose();
      const p = (n: number): string => `${n} (${((100 * n) / sets).toFixed(1)}%)`;
      console.log(`OVERLAP ${mode}: наборов ${sets}, ур. ${LEVELS.join(',')} | в конце: с перекрытием ${p(withFinal)}, пар ${pairsFinal}, макс. глубина ${maxFinal.toFixed(1)} u | за всё время: с перекрытием ${p(withAny)}, макс. глубина ${maxAny.toFixed(1)} u | при выпуске: наборов ${p(spawnSets)}, пар ${spawnPairs} | в пролёте: наборов ${p(flightSets)}, пар ${flightPairs}`);
    }, 3_600_000);
  }
});
