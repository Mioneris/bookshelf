import { style } from '../data/style';
import type { UiNumbers } from '../layout/screens';

const rare = style.rare as unknown as { spine: [number, number]; view3d: { tier_depth_u: number; zoom: { yaw_rad: number; fit: number } }; models: { size_u: { depth: number } } };
const ui = style.render3d.ui;
const L = style.geometry.layouts;
const G = style.geometry;
const F = style.ui.font.sizes;

/** Числа оформления экранов из style.json (виды в src/layout их сами не читают). */
export const uiNumbers: UiNumbers = {
  depth: { ui_face: style.render3d.depth_u.ui_face, book_spine: style.render3d.depth_u.book_spine, shelf_front: style.render3d.depth_u.shelf_front },
  overlay: ui.overlay,
  colors: { ink: style.ui.ink as string, on_accent: style.ui.on_accent as string, surface_dim: style.ui.surface_dim as string },
  tile: (style.ui as unknown as { size: { level_tile: [number, number] } }).size.level_tile,
  rare: { w: rare.spine[0], h: rare.spine[1], depth_u: rare.models.size_u.depth, tier_depth_u: rare.view3d.tier_depth_u },
  zoom: rare.view3d.zoom,
  icon_thick: ui.steps.icon_thick_u,
  star_thick: ui.steps.star_thick_u,
  panel_lift: ui.steps.panel_lift_u,
  content_lift: ui.steps.content_lift_u,
  collection_back: ui.steps.collection_back_u,
  collection_plaque_lift: ui.steps.collection_plaque_lift_u,
  font: {
    button: F.button, level: F.level, round_label: F.round_label, plaque: F.plaque, panel_title: F.panel_title, counter: F.counter, chance: F.chance, rare_miss: F.rare_miss,
    consent_title: F.consent_title, zoom_name: F.zoom_name, all_done_title: F.all_done_title, screen_title: F.screen_title, screen_title_plaque: F.screen_title_plaque, body: F.body, rare_fresh: F.rare_fresh, rare_name: F.rare_name, reveal_fresh: F.reveal_fresh,
  },
  reveal: { dim_depth_u: L.result_reveal.dim_depth_u, model_dx_k: L.result_reveal.model_dx_k },
  icon: { base: style.ui.icons.size_px, tile_star: style.ui.icons.use_px.tile_star, tile_lock: style.ui.icons.use_px.tile_lock, round_button: style.ui.size.round_button },
  panel: L.panel_content,
  levelTile: L.level_tile,
  board: { inner_w_px: G.shelf_inner_w_px, side_px: G.side_px, board_px: G.board_px, tier_inner_px: G.tier_inner_px },
  collectionZoom: L.collection_zoom,
  onDim: style.ui.on_dim,
};
