// Пример цели мини-корешками (spec «Цель словами и примером», R-48 п. 3; вид — style.json → ui.hud_v26.goal_example, R-49 п. 2).
// Чистые функции: состав примера по целям уровня и места мини-корешков. Без движка и DOM.
import type { GoalCfg } from '../domain/types';

/** Мини-корешок: [ранг оттенка, ранг высоты]. */
export type Spine = readonly [hue: number, hgt: number];
/** Пример: мини-ярусы сверху вниз, в каждом корешки слева направо. */
export type Example = readonly (readonly Spine[])[];

// Состав — правило spec (таблица «Цель словами и примером»), ранги, а не размеры вида.
// Допущение: в style.json → goal_example.kinds записан другой состав у height и cozy (R-49 до правки spec) — берём spec, вопрос в отчёт.
const COLOR_ASC: Spine[] = [[0, 2], [2, 2], [3, 2], [5, 2]];
const HEIGHT_ASC: Spine[] = [[4, 0], [4, 1], [4, 3], [4, 4]];
const COZY: Spine[] = [[1, 1], [2, 2], [2, 3], [3, 2]];
/** height scope tier ↑: два мини-яруса, оттенок на ярус, внутри по росту; ↓ — внутри наоборот */
const HEIGHT_TIER_ASC: Spine[][] = [[[0, 1], [0, 3]], [[5, 1], [5, 3]]];

const reversed = <T>(xs: readonly T[]): T[] => [...xs].reverse();
const orderRow = (asc: Spine[], dir: GoalCfg['dir']): Spine[] => (dir === 'desc' ? reversed(asc) : [...asc]);
const tierRows = (dir: GoalCfg['dir']): Spine[][] => HEIGHT_TIER_ASC.map((row) => orderRow(row, dir));

/**
 * Пример на чипе цели — всегда один ряд (spec: пример двух рядов только на баннере).
 * Допущение: у height scope tier на чипе два мини-яруса идут подряд в один ряд (чип 34 px, два ряда не помещаются).
 */
export function chipExample(goal: GoalCfg): Spine[] {
  if (goal.id === 'cozy') return [...COZY];
  if (goal.id === 'color') return orderRow(COLOR_ASC, goal.dir);
  return goal.scope === 'tier' ? tierRows(goal.dir).flat() : orderRow(HEIGHT_ASC, goal.dir);
}

/** Пример на баннере цели по ключу seen_goals: tiers и shade_tier — два мини-яруса, остальные — пример первой цели уровня. */
export function bannerExample(key: string, goals: readonly GoalCfg[]): Example {
  if (key === 'tiers') return [COLOR_ASC.slice(0, 2), COLOR_ASC.slice(2)];
  if (key === 'shade_tier') return tierRows('asc');
  return [chipExample(goals[0]!)];
}

/** Модель мини-корешка: книга толщины w24 (ui.hud_v26.goal_example). */
export const spineModel = ([hue, hgt]: Spine): string => `book_t${hue}_h${hgt}_w24`;

export interface ExampleLook {
  /** доля настоящего размера книги */
  k: number;
  gap_px: number;
  /** размер корешка [ширина, высота] в px при k = 1 (по каталогу моделей) */
  size: (s: Spine) => readonly [number, number];
}

/** Место мини-корешка: середина по x, низ (начало модели книги — низ, середина корешка), масштаб модели. */
export interface SpinePlace {
  model: string;
  cx: number;
  bottom: number;
  k: number;
}

/** Размер примера в px (zs = 1). */
export function exampleSize(ex: Example, look: ExampleLook): [w: number, h: number] {
  const w = Math.max(0, ...ex.map((row) => row.reduce((s, sp) => s + look.size(sp)[0] * look.k, 0) + Math.max(0, row.length - 1) * look.gap_px));
  const rowH = ex.map((row) => Math.max(0, ...row.map((sp) => look.size(sp)[1] * look.k)));
  return [w, rowH.reduce((s, h) => s + h, 0) + Math.max(0, ex.length - 1) * look.gap_px];
}

/**
 * Места мини-корешков: левый край примера на left, блок по вертикали посередине cy (+ dy).
 * В мини-ярусе низы корешков на одной линии («низ по нижней кромке»), мини-ярусы друг под другом через gap.
 */
export function placeExample(ex: Example, look: ExampleLook, left: number, cy: number, zs: number): SpinePlace[] {
  const [, h] = exampleSize(ex, look);
  let top = cy - (h * zs) / 2;
  const out: SpinePlace[] = [];
  for (const row of ex) {
    const rowH = Math.max(0, ...row.map((sp) => look.size(sp)[1] * look.k));
    const bottom = top + rowH * zs;
    let x = left;
    for (const s of row) {
      const w = look.size(s)[0] * look.k * zs;
      out.push({ model: spineModel(s), cx: x + w / 2, bottom, k: look.k });
      x += w + look.gap_px * zs;
    }
    top = bottom + look.gap_px * zs;
  }
  return out;
}

/**
 * Доля размера книги на баннере: пример «крупнее» чипа в отношении высот плашек (баннер / чип),
 * но не выше плашки баннера. Допущение (в style.json числа нет, R-49: «крупнее по scale баннера»).
 */
export function bannerExampleK(ex: Example, look: ExampleLook, chipH: number, bannerH: number): number {
  const unit = exampleSize(ex, { ...look, k: 1, gap_px: 0 })[1];
  const fit = (bannerH - Math.max(0, ex.length - 1) * look.gap_px) / unit;
  return Math.min((look.k * bannerH) / chipH, fit);
}
