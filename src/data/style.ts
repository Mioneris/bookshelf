import styleJson from '../../assets/style.json';

export type Rect = [number, number, number, number];
type V3 = [number, number, number];
type Pair = [number, number];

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
    /** R-30: содержимое панелей паузы, согласия, «Все пройдены» и списка языков, px группы */
    panel_content: {
      button: [number, number];
      pause: { buttons_y: number[]; sound_y: number };
      consent: { title_y: number; body_y: number; buttons_y: number[] };
      all_done: { title_y: number; body_y: number; button_y: number };
      lang: { title_y: number; first_y: number; step_y: number };
      body_max_w: number;
    };
    level_tile: { number_y: number; stars_y: number; star_step_px: number; lock_y: number; locked_alpha: number };
    /** R-34 (v19): отступ чипов целей от краёв верхней полосы, px (общий для обеих раскладок) */
    top_bar: { chip_inset_px: number };
    /** R-33 (v18): показ выпавшего издания «Крупно» (общее; числа раскладок — <о>.result.reveal) */
    /** R-33 (v18): мелочь «Моей полки» по семье темы — id из items.list */
    collection_trinkets: Record<'wood' | 'study' | 'kids', string>;
    result_reveal: { dim_depth_u: number; model_dx_k: number; close: string };
    /** R-34 (v19): метка подсказки слота выше низа яруса, px */
    slot_hint: { lift_px: number };
    goal_banner: { model: string; size_px: [number, number]; below_top_bar_px: number; icon_dx_px: number; text_dx_px: number; text_max_w_px: number; lift_u: number };
    near_banner: { pad_x_px: number; h_px: number; radius_px: number; top_dy_px: number; text_y_px: number; color: string; alpha: number };
    /** R-49 п. 2 (v26): чип с примером цели — шкала с bar_x_px */
    goal_chip_v26: { bar_x_px: number; example_left_px: number; example_scale_k: number };
    goal_chip: { icon_x_px: number; pct_right_px: number; pct_y: number; bar_x_px: number; bar_right_px: number; bar_y: number; bar_h_px: number; track_alpha: number; mark_r_px: number; highlight_line_px: number };
    collection_zoom: { max_h: number; model_dy_px: number; name_dy_px: number; name_side_px: number };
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
  /** множитель луча без composer (off), 0…1; по умолчанию 1 (R-41) */
  beam_direct_k?: number;
  /** R-44 п. 3 (v23): множитель окружения сцены в игре, на паузе и результате; нет ключа — 1 */
  env_k?: number;
  /** R-44 п. 3 (v23): порог bloom в игре, на паузе и результате; нет ключа — render3d.post.bloom.threshold */
  bloom_threshold?: number;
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
  /** composer со слоями scene/glow/ui без bloom (lite, R-43) */
  layers?: boolean;
  msaa: number;
  vignette?: boolean;
}
/** R-49 п. 3 (v26): свет верных стыков (render3d.junction_v26) */
export interface JunctionGlowData {
  color: string;
  depth_u: number;
  render_order: number;
  halo_w_px: number;
  height_k: number;
  lift_px: number;
  foot: { w_px: number; h_k: number };
  sprite: { line_px: [number, number]; line_x_stops: [number, number][]; line_y_stops: [number, number][]; foot_px: [number, number]; foot_stops: [number, number][] };
  profiles: Record<'full' | 'lite' | 'off', { alpha_k: number; foot: boolean }>;
  timing_ms: { flash_k: number; flash_at: number; settle_to: number; settle_at: number; fade: number };
}
export interface Render3d {
  junction_v26: JunctionGlowData;
  unit: number;
  models: {
    files: { file: string; catalog: string }[];
    env_intensity: Record<string, number>;
    anisotropy: number;
  };
  camera: { distance_u: number; eye_above_shelf_px: number; tilt_deg: number };
  depth_u: { wall: number; ui_face: number; book_spine: number; shelf_front: number; tray_front: number; lamp: number; hand_drag: number; tutorial_hand_lift: number; fx: number };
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
    overlay: { dim_depth_u: number; panel_depth_u: number; dim_depth_u_v25?: number; panel_depth_u_v25?: number; zoom_depth_u: number; dim_alpha: { pause: number; consent: number; zoom: number } };
    /** R-34 (v19): ступени глубины интерфейса, u от стены */
    steps: { icon_thick_u: number; star_thick_u: number; panel_lift_u: number; content_lift_u: number; text_lift_u: number; collection_back_u: number; collection_plaque_lift_u: number };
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
    dust: { count: number; color: string; alpha: number; radius: Pair; fall_px_s: Pair; life_ms: Pair; vx_px_s: Pair; delay_ms: Pair; spawn_h: number };
    sheets: { count: number; size: Pair; color: string; fall_px_s: Pair; sway_px: number; life_ms: number; inset_px: number; spawn_h: number; delay_ms: Pair; rot_rad: Pair; spin_rad_s: Pair; phase_rad: Pair; sway_period_ms: number };
    impact_puff: { min_speed_px_step: number; max: number; life_ms: number; radius: Pair; alpha: number; vx_px_s: Pair; vy_px_s: Pair; grow: Pair };
    /** R-30: частиц одновременно, доля пыли и листков в lite, круглый спрайт */
    max: number;
    lite_factor: number;
    sprite: { px: number; inner_px: number; stops: [number, number][] };
  };
  /** R-30: пульс «Встряхнуть» и выскок последней звезды */
  ui: { primary_pulse_amp: number; primary_pulse_rad_ms: number; star_pop_amp: number; star_pop_settle: number };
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
    /** R-30: глубина и размер свечения лампы */
    warm_depth_u: number;
    warm_size_k: number;
  };
  physics: {
    falling: { friction: number; restitution: number; restitution_item: number };
    tray: { friction: number; restitution: number };
    standing: { friction: number; restitution: number };
  };
}
/** ui.hud_v26.goal_example: мини-корешки book_t<hue>_h<hgt>_w24 в масштабе scale_k (px — при масштабе зон 1) */
export interface GoalExampleData {
  scale_k: number;
  gap_px: number;
  left_px: number;
  dy_px: number;
  z_px: number;
  bar_x_px: number;
  icon_hidden: boolean;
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
    icons: { list: string[]; size_px: number; use_px: { round_button: number; chip: number; button: number; tile_star: number; tile_lock: number; result_stars: number[]; hand: number } };
    font: { sizes: Record<'chip' | 'button' | 'level' | 'round_label' | 'plaque' | 'panel_title' | 'counter' | 'chance' | 'rare_miss' | 'consent_title' | 'zoom_name' | 'near_banner' | 'all_done_title' | 'screen_title' | 'screen_title_plaque' | 'body' | 'rare_fresh' | 'rare_name' | 'goal_banner' | 'reveal_fresh', number> };
    on_dim: string;
    radius: { button: number; chip: number; tile: number };
    size: { button: [number, number]; chip: [number, number]; round_button: number; level_tile: [number, number] };
    surface: string;
    surface_dim: string;
    ink: string;
    accent: string;
    on_accent: string;
    star: string;
    star_empty: string;
    cozy: string;
    disabled_alpha: number;
    /** R-49 п. 1–2 (v26): пример цели мини-корешками на чипе и баннере */
    hud_v26: { goal_example: GoalExampleData };
  };
  rare: { editions: { id: string }[] };
  render3d: Render3d;
}

/** Типизированная читалка `assets/style.json`. Домен её не импортирует. */
export const style = styleJson as unknown as Style;
