// Чистая математика ввода: куда попал палец. Без DOM, three и Rapier — тестируется на списке точек.
export interface PickItem {
  id: number;
  /** центр по X от центра стеллажа, u */
  x: number;
  w: number;
}

/**
 * Предмет на ярусе по X (u). Зона — не уже `minU` вокруг центра; где зоны соседей пересекаются,
 * граница посередине пересечения (два тонких рядом делят зону пополам). Мимо всех — null.
 */
export function pickOnTier(items: PickItem[], x: number, minU: number): number | null {
  if (!items.length) return null;
  const s = [...items].sort((a, b) => a.x - b.x);
  const zone = s.map((it) => {
    const hw = Math.max(it.w, minU) / 2;
    return { id: it.id, l: it.x - hw, r: it.x + hw };
  });
  for (let i = 0; i + 1 < zone.length; i++) {
    const a = zone[i]!;
    const b = zone[i + 1]!;
    if (a.r > b.l) {
      const m = (a.r + b.l) / 2;
      a.r = m;
      b.l = m;
    }
  }
  const z = zone.find((q) => x >= q.l && x <= q.r);
  return z ? z.id : null;
}

/** Ярус по высоте: y — px вниз от верха блока стеллажа; допуск — весь ярус (от верха доски яруса до верха следующей). */
export function tierAtY(yPx: number, tiers: number, pitchPx: number): number | null {
  if (yPx < 0) return null;
  const t = Math.floor(yPx / pitchPx);
  return t >= 0 && t < tiers ? t : null;
}

/** Невидимая зона нажатия не меньше min_hit_css_px: прямоугольник [x,y,w,h] в css px растёт вокруг центра. */
export function hitRect(r: [number, number, number, number], minCss: number): [number, number, number, number] {
  const w = Math.max(r[2], minCss);
  const h = Math.max(r[3], minCss);
  return [r[0] + r[2] / 2 - w / 2, r[1] + r[3] / 2 - h / 2, w, h];
}

export const inRect = (r: readonly [number, number, number, number], x: number, y: number): boolean =>
  x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];

/** Ход руки обучения 0…1 по часам: пауза `pause` доли цикла в начале и конце, между ними 0→1 (config.json → tutorial). */
export function handProgress(clockMs: number, periodMs: number, pause: number): number {
  const k = (clockMs % periodMs) / periodMs;
  return k < pause ? 0 : k > 1 - pause ? 1 : (k - pause) / (1 - 2 * pause);
}

/** Конец показа баннера «почти» и конец подсветки цели, мс по часам партии (config.json → ui). */
export function nearTimeline(startMs: number, bannerMs: number, highlightMs: number): { bannerUntil: number; highlightUntil: number } {
  const bannerUntil = startMs + bannerMs;
  return { bannerUntil, highlightUntil: bannerUntil + highlightMs };
}

/**
 * Какая зона нажатия под пальцем (css px): настоящие зоны (не уже minCss, разведены между собой), иначе зона «в любом месте» (нулевой прямоугольник).
 * hitRect — переводит логический прямоугольник в css (layout/hud.hitRectCss), separate — разводит соседей.
 */
export function pickHit(
  hits: readonly { id: string; rect: readonly [number, number, number, number] }[],
  toCss: (rects: [number, number, number, number][]) => [number, number, number, number][],
  x: number,
  y: number,
): string | null {
  const real = hits.filter((h) => h.rect[2] > 0);
  const css = toCss(real.map((h) => [...h.rect] as [number, number, number, number]));
  for (let i = 0; i < real.length; i++) if (inRect(css[i]!, x, y)) return real[i]!.id;
  return hits.find((h) => h.rect[2] === 0)?.id ?? null;
}
