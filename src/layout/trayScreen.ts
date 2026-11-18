// Экранный прямоугольник настоящего ящика (логические px раскладки) — для руки обучения и баннера цели.
// Портрет: ящик на below_shelf_u ниже стеллажа и на оси стеллажа; ландшафт: ось и пол по trayWorld. zones.tray в портрете — зона из данных
// (она сдвигается долей extra_h.gap и на высоких окнах ниже ящика), поэтому для привязки к ящику не годится.
import { trayBounds } from './slide';
import type { GameLayout, Rect, SlideContext } from './layout';

export function screenTrayRect(l: GameLayout, c: SlideContext, belowShelfU: number): Rect {
  const ws = l.worldScale;
  const shelfH = l.zones.shelf[3] / ws; // высота стеллажа, px мира при масштабе 1
  const tw = l.trayWorld ?? { x: 0, belowShelf: belowShelfU * c.pxPerU };
  return trayBounds(c, ws, l.anchor, [l.eyeX, l.anchor[1] - l.eyeAbovePx], tw.x, shelfH + tw.belowShelf);
}
