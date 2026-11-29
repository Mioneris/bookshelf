/** Чистая математика влёта и выезда книги (R-44, style v23): без three, проверяется тестами. */

/** smootherstep: 0 при x ≤ 0, 1 при x ≥ 1, нулевые первая и вторая производные на концах. */
export function smootherstep(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10);
}

/**
 * Влёт книги из руки на место (motion.place_v23): доля пути q для x, y и масштаба и глубина.
 * Глубина идёт от handFront к spine и приходит к ней на доле zUntil пути; дуги и притопа нет.
 */
export function flightAt(k: number, zUntil: number, handFront: number, spine: number): { q: number; depth: number } {
  const q = smootherstep(k);
  const qz = smootherstep(k / zUntil);
  return { q, depth: handFront + (spine - handFront) * qz };
}
