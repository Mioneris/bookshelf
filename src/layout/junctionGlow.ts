// R-49 п. 3 (style v26): свет верных стыков — чистая часть: положение швов и кривая яркости. Без движка и DOM.
// Правила стыков и список `junctions(shelf, goals, cfg)` — домен (R-48, spec «Стыки: живой отклик»); здесь только вид.
// Числа — style.json → render3d.junction_v26.

/** Предмет яруса для вида: ширина на ярусе (u), мелочь, ранг высоты (у мелочи не нужен). */
export interface GlowItem {
  w: number;
  small: boolean;
  hgt: number;
  /** id предмета (Ф3н): ключ шва — пара id, тогда шов, который лишь сдвинулся, не вспыхивает заново */
  id?: number;
}
/** Стык из домена: a слева, b справа; индексы — позиции на ярусе вместе с мелочами (spec «Пересчёт»). */
export interface JunctionRef {
  a: readonly [number, number];
  b: readonly [number, number];
  ok: boolean;
}
export type SeamKind = 'seam' | 'small' | 'carry';
/** Шов со светом: ярус, x от центра яруса (u), высота стержня (px опорного экрана). */
export interface Seam {
  tier: number;
  xU: number;
  hPx: number;
  kind: SeamKind;
  /** ключ стыка «id a>id b», если у предметов есть id (Ф3н) */
  key?: string;
}
export interface GlowTiming {
  flash_k: number;
  flash_at: number;
  settle_to: number;
  settle_at: number;
  fade: number;
}
export interface GlowProfile {
  alpha_k: number;
  foot: boolean;
}

const sumW = (row: GlowItem[], from: number, to: number): number => {
  let s = 0;
  for (let i = from; i < to; i++) s += row[i]!.w;
  return s;
};

/**
 * Швы для верных стыков (неверные света не получают). Место — как у слотов подсказки: x = −tierCapU / 2 + Σw слева.
 * «seam»: правый край a; «small»: середина отрезка мелочи между a и b; «carry» (через границу ярусов): левый край b на ярусе b.
 */
export function glowSeams(rows: GlowItem[][], junctions: JunctionRef[], tierCapU: number, heightPx: number[], heightK: number): Seam[] {
  const out: Seam[] = [];
  for (const j of junctions) {
    if (!j.ok) continue;
    const [ta, ia] = j.a;
    const [tb, ib] = j.b;
    const ra = rows[ta];
    const rb = rows[tb];
    if (!ra || !rb || !ra[ia] || !rb[ib]) continue;
    const h = Math.min(heightPx[ra[ia]!.hgt] ?? 0, heightPx[rb[ib]!.hgt] ?? 0) * heightK;
    const idA = ra[ia]!.id;
    const idB = rb[ib]!.id;
    const key = idA !== undefined && idB !== undefined ? { key: `${idA}>${idB}` } : {};
    if (ta !== tb) {
      out.push({ tier: tb, xU: -tierCapU / 2 + sumW(rb, 0, ib), hPx: h, kind: 'carry', ...key });
      continue;
    }
    const right = sumW(ra, 0, ia + 1);
    if (ib === ia + 1) out.push({ tier: ta, xU: -tierCapU / 2 + right, hPx: h, kind: 'seam', ...key });
    else out.push({ tier: ta, xU: -tierCapU / 2 + (right + sumW(ra, 0, ib)) / 2, hPx: h, kind: 'small', ...key });
  }
  return out;
}

const easeOut = (x: number): number => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

/** Яркость света t мс после появления стыка: 0 → flash_k за flash_at (ease-out), спад к settle_to за settle_at, дальше ровно. */
export function glowLevel(tMs: number, T: GlowTiming): number {
  if (tMs <= 0) return 0;
  if (tMs < T.flash_at) return T.flash_k * easeOut(tMs / T.flash_at);
  if (tMs < T.settle_at) return T.flash_k + (T.settle_to - T.flash_k) * easeOut((tMs - T.flash_at) / (T.settle_at - T.flash_at));
  return T.settle_to;
}

/** Множитель угасания через tMs после того, как стык разошёлся: 1 → 0 линейно за fade. */
export const glowFade = (tMs: number, T: GlowTiming): number => Math.min(1, Math.max(0, 1 - tMs / T.fade));
