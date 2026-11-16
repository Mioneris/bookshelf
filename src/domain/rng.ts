// ГСЧ и ранги — по эталону prototype/index.html (mulberry32, hashSeed, shuffle, roundHalfEven, spreadRanks).
const EPS = 1e-9;

export function mulberry32(a: number): () => number {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}

export function shuffle<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = arr[i] as T;
    arr[i] = arr[j] as T;
    arr[j] = t;
  }
  return arr;
}

/** Как round() в Python: .5 к чётному (3 оттенка = ранги 0, 2, 5). */
export function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const d = x - f;
  if (d < 0.5 - EPS) return f;
  if (d > 0.5 + EPS) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

/** count различных рангов, равномерно из 0..maxRank. */
export function spreadRanks(count: number, maxRank: number): number[] {
  if (count <= 1) return [Math.round(maxRank / 2)];
  const r: number[] = [];
  for (let i = 0; i < count; i++) r.push(roundHalfEven((i * maxRank) / (count - 1)));
  return r;
}
