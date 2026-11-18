import styleJson from '../../assets/style.json';

export type Rect = [number, number, number, number];
type V3 = [number, number, number];

export interface GameZones {
  top_bar: Rect;
  shelf: Rect;
  tray: Rect;
  buttons: Rect;
  lamp_pivot_x: number;
  /** R-17: слоты трёх кнопок внутри зоны buttons, от её левого верхнего угла */
  slots: { ad_hint: Rect; ad_reshake: Rect; primary: Rect; primary_solo: Rect };
}
export interface LayoutOrient {
  ref: [number, number];
  extra_w: Record<string, number>;
  extra_h: Record<string, number>;
  game: GameZones;
}
export interface Geometry {
  ref_screen: { portrait: [number, number]; landscape: [number, number] };
  px_per_u: number;
  height_px: number[];
  tier_pitch_px: number;
  in_hand: { scale: number; rot_deg: number };
  tier_inner_px: number;
  board_px: number;
  side_px: number;
  shelf_inner_w_px: number;
  shelf_h_px: number;
  tray: { w: number; h: number };
  layouts: {
    safe: { min_margin_px: number };
    lamp: { gap_to_shelf_px: number; cord_min_px: number; cord_max_px: number };
    transition_ms: number;
    buttons: {
      models: { reward: string; primary_on: string; primary_off: string; solo_on: string; solo_off: string };
      label: { icon_px: number; gap_px: number; font: { line1: number; line2: number }; weights: [number, number]; line_y: [number, number]; text: Record<string, Record<string, [string, string]>> };
    };
    portrait: LayoutOrient;
    landscape: LayoutOrient & { extra_w: { gap_max: number } & Record<string, number> };
  };
}
export interface ShelfForm {
  board?: string;
  side?: string;
  top?: string;
  top_px?: number;
  overhang_u?: number;
}
export interface Theme {
  name: string;
  family: string;
  wall_pattern: string;
  wall_file?: string;
  wall_tile_px: [number, number];
  wall: string;
  wall_stripe: string;
  back: string;
  board: string;
  side: string;
  tray: string;
  tray_line: string;
  lamp: 'cone' | 'dome';
  lamp_shade: string;
  cord?: string;
  ambient: V3;
  light: V3;
  light_power: number;
  shelf: string;
  shelf_form?: ShelfForm;
}
export type ThemeId = 'wood' | 'wood_light' | 'study_panels' | 'study_graphite' | 'kids_rainbows' | 'kids_unicorns';
export const THEME_IDS: ThemeId[] = ['wood', 'wood_light', 'study_panels', 'study_graphite', 'kids_rainbows', 'kids_unicorns'];

export interface Profile {
  dpr_max: number;
  shadow_px: number;
  bloom: boolean;
  msaa: number;
  vignette?: boolean;
}
export interface Render3d {
  unit: number;
  models: {
    files: { file: string; catalog: string }[];
    env_intensity: Record<string, number>;
    anisotropy: number;
  };
  camera: { distance_u: number; eye_above_shelf_px: number; tilt_deg: number };
  depth_u: { wall: number; ui_face: number; book_spine: number; shelf_front: number; tray_front: number; lamp: number };
  shelf: {
    board_w_u: number;
    board_overhang_u: number;
    side_overhang_u: number;
    side_out_px: number;
    side_forward_u: number;
    landscape_board_scale_x: number;
  };
  tray: { inner_w_u: number; rim_h_u: number; wall_u: number; below_shelf_u: number };
  ui: {
    thick_u: number;
    standoff_u: number;
    text_material: string;
    min_hit_css_px: number;
    overlay: { dim_depth_u: number; panel_depth_u: number; zoom_depth_u: number; dim_alpha: { pause: number; consent: number; zoom: number } };
  };
  light: {
    exposure: number;
    hemisphere: { intensity: number; ground_factor: V3 };
    environment: { intensity: string };
    spot: { intensity: number; distance_u: number; angle_rad: number; penumbra: number; decay: number; target_from_bulb_u: V3 };
  };
  shadow: { type: string; radius: number; bias: number; normal_bias: number; near_u: number; far_u: number; no_cast: string[] };
  beam: { top_r_u: number; bottom_r_u: number; length_u: number; flatten_z: number; strength: number };
  post: {
    bloom: { strength: number; radius: number; threshold: number; scale: number };
    vignette: { start: number; end: number; alpha: number; color: V3 };
  };
  profiles: { full: Profile; lite: Profile; off: Profile };
  budgets: Record<string, number>;
}
export interface Lamp {
  cord_color: string;
  bulb_from_pivot_px: number;
  idle_deg: number;
  idle_period_ms: number;
  spring_k: number;
  damping: number;
  max_deg: number;
  light_follow_per_s: number;
  models: { cone: string; dome: string };
}
export interface Motion {
  shake: {
    duration_ms: number;
    period_ms: number;
    amp_x_px: number;
    amp_y_px: number;
    release_from_ms: number;
    release_tier_step_ms: number;
    release_wave_ms: number;
    release_jitter_ms: number;
    lamp_kick_deg_s: number;
    early_release_angle_rad: number;
    early_release_after_ms: number;
  };
  fx: {
    dust: { count: number; color: string; alpha: number; radius: [number, number]; fall_px_s: [number, number]; life_ms: [number, number] };
    sheets: { count: number; size: [number, number]; color: string; fall_px_s: [number, number]; sway_px: number; life_ms: number };
    impact_puff: { min_speed_px_step: number; max: number; life_ms: number; radius: [number, number]; alpha: number };
  };
  place: {
    flight_ms: number;
    arc_px: number;
    stomp_amp: number;
    stomp_decay: number;
    stomp_freq: number;
    neighbor_jiggle_rad: number;
    jiggle_decay: number;
    jiggle_freq: number;
    flash_color: string;
    flash_alpha: number;
    flash_ms: number;
  };
  finale: {
    wave_delay_ms: number;
    wave_step_ms: number;
    hop_px: number;
    hop_ms: number;
    warm_color: string;
    warm_alpha: number;
    /** R-21/R-24: доля warm_alpha для ★0…★3 */
    glow_by_stars: [number, number, number, number];
    /** R-24: скрытый множитель свечения (раньше 0,6 в fx.ts) */
    warm_gain: number;
    warm_ramp_ms: number;
    stars_from_ms: number;
    stars_step_ms: number;
    star_pop_ms: number;
  };
  physics: {
    falling: { friction: number; restitution: number; restitution_item: number };
    tray: { friction: number; restitution: number };
    standing: { friction: number; restitution: number };
  };
}
export interface Style {
  geometry: Geometry;
  themes: Record<ThemeId, Theme>;
  lamp: Lamp;
  motion: Motion;
  items: { list: { id: string; w: number; h: number }[] };
  theme_families: Record<string, string[]>;
  ui: {
    models: unknown;
    icons: { list: string[] };
    surface: string;
    surface_dim: string;
    ink: string;
    accent: string;
    on_accent: string;
    star: string;
    star_empty: string;
    cozy: string;
    disabled_alpha: number;
  };
  rare: { editions: { id: string }[] };
  render3d: Render3d;
}

/** Типизированная читалка `assets/style.json`. Домен её не импортирует. */
export const style = styleJson as unknown as Style;
