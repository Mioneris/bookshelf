/** Детерминированный режим стенда кадров (?det=<зерно>, только dev и build:measure). */

/** mulberry32: маленький генератор с фиксированным зерном */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Подменяет Math.random зерном; возвращает true, если режим включён (?det=N, N ≥ 1). */
export function installDet(q: URLSearchParams): boolean {
  const seed = Number(q.get('det'));
  if (!Number.isFinite(seed) || seed < 1) return false;
  Math.random = seededRandom(seed);
  return true;
}
