import { BufferGeometry, Group, Material, Matrix4, Mesh } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { config } from '../data/config';
import { style, type ThemeId } from '../data/style';
import type { ModelLibrary } from './models/library';
import { PX, U } from './coords';

const G = style.geometry;
const R = style.render3d;

export interface ShelfMetrics {
  tiers: number;
  /** высота блока стеллажа, px */
  heightPx: number;
  /** y верха доски яруса i в локальных px (0 = верх блока, вниз) */
  boardTopPx: (i: number) => number;
  /** y пола яруса i (верх нижней доски) — на нём стоят предметы */
  floorPx: (i: number) => number;
}

export function shelfMetrics(tiers: number): ShelfMetrics {
  return {
    tiers,
    heightPx: tiers * G.tier_pitch_px + G.board_px,
    boardTopPx: (i) => i * G.tier_pitch_px,
    floorPx: (i) => (i + 1) * G.tier_pitch_px,
  };
}

/**
 * Стеллаж из моделей: tiers + 1 досок, пара боковин и задник на ярус, навершие темы.
 * Всё статичное сливается по материалу (mergeGeometries) → вызовов ≈ числу материалов.
 * Локальная система: начало — центр верха блока по X, верх блока по Y, фасад по Z; мировые единицы.
 */
export function buildShelf(lib: ModelLibrary, themeId: ThemeId, tiers: number, landscape: boolean): Group {
  const theme = style.themes[themeId];
  const suffix = theme.shelf === 'common' ? '' : `_${themeId}`;
  const buckets = new Map<Material, BufferGeometry[]>();
  const put = (name: string, tx: number, ty: number, tz: number, sx = 1): void => {
    if (!lib.has(name)) return;
    for (const part of lib.baked(name)) {
      const g = part.geometry.clone();
      g.applyMatrix4(new Matrix4().makeScale(sx, 1, 1).setPosition(tx, ty, tz));
      // setPosition после makeScale: сначала масштаб модели по X, потом сдвиг
      let list = buckets.get(part.material);
      if (!list) buckets.set(part.material, (list = []));
      list.push(g);
    }
  };
  const boardSx = landscape ? R.shelf.landscape_board_scale_x : 1;
  const m = shelfMetrics(tiers);
  const halfInnerU = (G.shelf_inner_w_px / G.px_per_u) / 2; // 180 u: внутренний край боковины
  const sideCenterU = halfInnerU + lib.sizeU(`shelf_side${suffix}`)[0] / 2; // ширина боковины — size_u каталога, внутренний край на 180

  // доски: на уровне i, низ доски = верх блока − (i·pitch + board)
  for (let i = 0; i <= tiers; i++) {
    put(`shelf_board${suffix}`, 0, -(m.boardTopPx(i) + G.board_px) * PX, 0, boardSx);
  }
  for (let i = 0; i < tiers; i++) {
    const floorY = -m.floorPx(i) * PX; // верх нижней доски
    for (const sgn of [-1, 1]) put(`shelf_side${suffix}`, sgn * sideCenterU * U, floorY, 0);
    // задник: низ = низ нижней доски, высота 90 px; ставим у стены (фасад − 62 u)
    put('shelf_back', 0, floorY - G.board_px * PX, -(R.depth_u.shelf_front - 2) * U);
  }
  if (theme.shelf_form?.top) put(`shelf_top${suffix}`, 0, 0, 0, boardSx);

  const group = new Group();
  group.name = 'shelf';
  for (const [mat, list] of buckets) {
    const merged = mergeGeometries(list, false);
    const mesh = new Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    list.forEach((g) => g.dispose());
  }
  return group;
}

export const shelfTiersOf = (level: number): number => config.levels[level - 1]?.tiers ?? 3;
