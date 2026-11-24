// Раскладка интерфейса партии — чистые функции (размер окна → прямоугольники). Без DOM и движка.
// Игра: сверху пауза, чипы целей, звук; снизу три кнопки в ряд (R-17): две награды слева, «Встряхнуть» / «Готово» справа
// (слоты — style.json → geometry.layouts.<…>.game_v12[_work].slots; взятая награда исчезает, места не двигаются; без наград — primary_solo).
// Результат: панель по geometry.layouts.<…>.result. Все прямоугольники — логические px окна [x, y, w, h].
import type { GameLayout, LayoutData, Rect } from './layout';

export interface HudRects {
  pause: Rect;
  sound: Rect;
  chips: Rect[];
  adHint: Rect;
  adReshake: Rect;
  /** «Встряхнуть» / «Готово» рядом с наградами (слот primary) */
  primary: Rect;
  /** то же по центру, когда наград нет (слот primary_solo) */
  primarySolo: Rect;
}

type SlotRect = [number, number, number, number];
interface Slots {
  ad_hint: SlotRect;
  ad_reshake: SlotRect;
  primary: SlotRect;
  primary_solo: SlotRect;
}

const CHIP: [number, number] = [112, 34];
const ROUND = 32;

const centered = (cx: number, cy: number, w: number, h: number): Rect => [cx - w / 2, cy - h / 2, w, h];

/** Подпись награды в две строки: «Реклама: подсказка» → [«Реклама», «подсказка»] (строка локали режется по «: »). */
export function splitRewardLabel(text: string): [string, string] {
  const i = text.indexOf(': ');
  return i < 0 ? [text, ''] : [text.slice(0, i), text.slice(i + 2)];
}

/** Слоты кнопок — из положения раскладки: портрет game_v12; ландшафт game_v12 («встряска») или game_v12_work («работа»). */
function gameSlots(data: LayoutData, l: GameLayout): Slots {
  const o = data.layouts[l.orientation];
  const v = l.orientation === 'landscape' && l.position === 'work' ? o.game_v12_work : o.game_v12;
  const slots = (v as unknown as { slots?: Slots } | undefined)?.slots;
  if (!slots) throw new Error(`layouts.${l.orientation}: нет slots в game_v12${l.position === 'work' ? '_work' : ''}`);
  return slots;
}

/** Прямоугольники нарисованных элементов игры. goals — число чипов (1–2). */
export function gameRects(data: LayoutData, l: GameLayout, goals: number): HudRects {
  const slots = gameSlots(data, l);
  const zs = l.zoneScale;
  const slot = (r: SlotRect): Rect => [bt0[0]! + r[0] * zs, bt0[1]! + r[1] * zs, r[2] * zs, r[3] * zs];
  const tb = l.zones.top_bar;
  const bt = l.zones.buttons;
  const bt0 = [bt[0], bt[1]];
  const cy = tb[1] + tb[3] / 2;
  const chipW = CHIP[0] * zs;
  const chips: Rect[] = [];
  const inset = data.layouts.top_bar.chip_inset_px * zs;
  const left = tb[0] + inset + chipW / 2;
  const right = tb[0] + tb[2] - inset - chipW / 2;
  chips.push(centered(left, cy, chipW, CHIP[1] * zs));
  if (goals > 1) chips.push(centered(right, cy, chipW, CHIP[1] * zs));
  return {
    pause: centered(tb[0] + (ROUND / 2) * zs, cy, ROUND * zs, ROUND * zs),
    sound: centered(tb[0] + tb[2] - (ROUND / 2) * zs, cy, ROUND * zs, ROUND * zs),
    chips,
    adHint: slot(slots.ad_hint),
    adReshake: slot(slots.ad_reshake),
    primary: slot(slots.primary),
    primarySolo: slot(slots.primary_solo),
  };
}

export interface ResultRects {
  panel: Rect;
  stars: Rect[];
  chips: Rect[];
  next: Rect;
  again: Rect;
  /** сдвиг группы экрана в окне, логические px (центр безопасной зоны) */
  offset: [number, number];
}

const STAR_PX = [48, 56, 48];

/** Экран результата: числа из geometry.layouts.<ориентация>.result; группа по центру безопасной зоны. */
export function resultRects(data: LayoutData, l: GameLayout, goals: number): ResultRects {
  const o = data.layouts[l.orientation];
  const r = (o as unknown as { result: Record<string, unknown> }).result as {
    panel: Rect;
    stars: { cy: number; cx: number[] };
    chips: [number, number][];
    next: Rect;
    again: Rect;
  };
  const zs = l.zoneScale;
  const [rw, rh] = o.ref;
  const ox = l.safe[0] + (l.safe[2] - rw * zs) / 2;
  const oy = l.safe[1] + (l.safe[3] - rh * zs) / 2;
  const at = (x: number, y: number, w: number, h: number): Rect => [ox + x * zs, oy + y * zs, w * zs, h * zs];
  return {
    panel: at(...r.panel),
    stars: r.stars.cx.map((cx, i) => at(cx - STAR_PX[i]! / 2, r.stars.cy - STAR_PX[i]! / 2, STAR_PX[i]!, STAR_PX[i]!)),
    chips: r.chips.slice(0, goals).map(([x, y]) => at(x, y, CHIP[0], CHIP[1])),
    next: at(...r.next),
    again: at(...r.again),
    offset: [ox, oy],
  };
}

/** Невидимая зона нажатия: нарисованный прямоугольник в css px растёт до minCss вокруг центра. */
export function hitRectCss(r: Rect, k: number, minCss: number): Rect {
  const w = Math.max(r[2] * k, minCss);
  const h = Math.max(r[3] * k, minCss);
  return [(r[0] + r[2] / 2) * k - w / 2, (r[1] + r[3] / 2) * k - h / 2, w, h];
}

/** Разводит пересекающиеся зоны: общая граница посередине (по оси меньшего заглубления). */
export function separate(rects: Rect[]): Rect[] {
  const out = rects.map((r) => [...r] as Rect);
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i]!;
      const b = out[j]!;
      const ox = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
      const oy = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
      if (ox <= 0 || oy <= 0) continue;
      if (ox <= oy) {
        const aLeft = a[0] + a[2] / 2 < b[0] + b[2] / 2;
        const [L, R] = aLeft ? [a, b] : [b, a];
        const cut = ox / 2;
        L[2] -= cut;
        R[0] += cut;
        R[2] -= cut;
      } else {
        const aTop = a[1] + a[3] / 2 < b[1] + b[3] / 2;
        const [T, B] = aTop ? [a, b] : [b, a];
        const cut = oy / 2;
        T[3] -= cut;
        B[1] += cut;
        B[3] -= cut;
      }
    }
  }
  return out;
}
