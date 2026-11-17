// Вид экрана как данные: список моделей, текстов и зон нажатия в логических px окна. Без DOM и движка (ESLint).
import type { Rect } from './layout';

export interface ModelEl {
  model: string;
  /** точка начала модели в логических px (у плиток и иконок — центр лицевой грани, у редких — низ корешка, у стеллажа — центр верха) */
  cx: number;
  cy: number;
  /** глубина лицевой грани, u */
  depth: number;
  /** общий масштаб (уже с zoneScale) */
  scale: number;
  sx?: number;
  sy?: number;
  /** сжатие по глубине (издание на ярусе) */
  sz?: number;
  /** поворот вокруг Y, рад (издание крупно) */
  ry?: number;
  alpha?: number;
  /** цвет клона материала (задник яруса, силуэт) */
  tint?: string;
  /** неподвижное: сливается в один меш на материал */
  merge?: boolean;
}

export interface TextEl {
  text: string;
  cx: number;
  cy: number;
  size: number;
  weight?: 400 | 700;
  color: string;
  align?: 'center' | 'left' | 'right';
  alpha?: number;
  /** перенос по словам: максимальная ширина строки, логические px (уже с zoneScale) */
  maxW?: number;
}

export interface RectEl {
  rect: Rect;
  color: string;
}

export interface HitEl {
  id: string;
  /** нарисованный прямоугольник; зона нажатия растёт до 44 css px вокруг центра */
  rect: Rect;
}

export interface View {
  models: ModelEl[];
  texts: TextEl[];
  /** плоские прямоугольники (делитель панели) — рисуются в слое текста под подписями */
  rects?: RectEl[];
  hits: HitEl[];
  /** затемнение поверх сцены: непрозрачность линейного света и глубина */
  dim?: { alpha: number; depth: number };
}

export const emptyView = (): View => ({ models: [], texts: [], hits: [] });
