import { screenTrayRect } from '../layout/trayScreen';
import type { GameLayout, Rect } from '../layout/layout';
import { slideContext } from './slideContext';
import { style } from './style';

/** Прямоугольник настоящего ящика на экране (логические px) по числам из данных. */
export const trayScreenRect = (l: GameLayout): Rect => screenTrayRect(l, slideContext, style.render3d.tray.below_shelf_u);
