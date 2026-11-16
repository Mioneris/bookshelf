import { Color, type Material, type MeshStandardMaterial } from 'three';
import { style, type Theme, type ThemeId } from '../data/style';
import type { ModelLibrary } from './models/library';

const set = (m: Material | undefined, hex: string | undefined): void => {
  if (m && hex) (m as MeshStandardMaterial).color.set(new Color(hex));
};

/** Цвета дерева и ламп по теме — меняем материалы на месте, модели не перегружаются. */
export function recolorModels(lib: ModelLibrary, t: Theme): void {
  const m = lib.materials;
  set(m.get('wood_board'), t.board);
  set(m.get('wood_side'), t.side);
  set(m.get('wood_back'), t.back);
  set(m.get('lamp_shade'), t.lamp_shade);
  set(m.get('shade_m'), t.lamp_shade);
  set(m.get('cord_m'), t.cord);
  set(m.get('lamp_cord'), style.lamp.cord_color);
}

export const themeOf = (id: ThemeId): Theme => style.themes[id];
