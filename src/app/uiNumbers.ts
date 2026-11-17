import { style } from '../data/style';
import type { UiNumbers } from '../layout/screens';

const rare = style.rare as unknown as { spine: [number, number]; view3d: { tier_depth_u: number; zoom: { yaw_rad: number; fit: number } }; models: { size_u: { depth: number } } };
const ui = style.render3d.ui;

/** Числа оформления экранов из style.json (виды в src/layout их сами не читают). */
export const uiNumbers: UiNumbers = {
  depth: { ui_face: style.render3d.depth_u.ui_face, book_spine: style.render3d.depth_u.book_spine, shelf_front: style.render3d.depth_u.shelf_front },
  overlay: ui.overlay,
  colors: { ink: style.ui.ink as string, on_accent: style.ui.on_accent as string, surface_dim: style.ui.surface_dim as string },
  tile: (style.ui as unknown as { size: { level_tile: [number, number] } }).size.level_tile,
  rare: { w: rare.spine[0], h: rare.spine[1], depth_u: rare.models.size_u.depth, tier_depth_u: rare.view3d.tier_depth_u },
  zoom: rare.view3d.zoom,
  icon_thick: 1.8,
  star_thick: 2.6,
};
