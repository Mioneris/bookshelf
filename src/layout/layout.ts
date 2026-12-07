// Раскладка экрана game — чистая функция (размер окна, отступы) → зоны.
// Без DOM и движка (ESLint). Данные приходят параметром (style.json → geometry).
// Правила: STYLE.md «Раскладки», style.json → geometry.layouts.

export type Rect = [number, number, number, number];
export type Orientation = 'portrait' | 'landscape';

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export const NO_INSETS: SafeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

export interface GameZonesData {
  top_bar: Rect;
  shelf: Rect;
  tray: Rect;
  buttons: Rect;
  lamp_pivot_x: number;
  /** R-46 (v24): подвес лампы рабочего положения ландшафта — середина просвета стеллаж—ящик; нет ключа — lamp_pivot_x */
  lamp_pivot_x_v24?: number;
  /** R-47 (v25): шнур лампы рабочего положения ландшафта — по верху ящика: tray_top − above_tray_px − drop_px − pivotY, не короче min_px; нет ключа — прежнее правило */
  lamp_cord_rule_v25?: { above_tray_px: number; drop_px: number; min_px: number };
}
/** Раскладка «ящик перед кромкой досок» (R-20, v12): зоны уже в масштабе мира; world_scale множит размер мира сверх zoneScale. */
export interface GameV12Data extends GameZonesData {
  world_scale: number;
  eye_above_shelf_px: number;
  /** Ф2з (ландшафт): правило глаза камеры и колонки положения */
  eye_x?: { rule: 'left_block_center' | 'window_center'; ref: number };
  columns?: { left: ZoneName[]; right: ZoneName[] };
  /** мир положения для переезда: ось ящика от оси стеллажа и верх пола от верха стеллажа, px мира при масштабе 1 */
  world?: { world_scale: number; anchor: [number, number]; eye_x: number; tray_x_px: number; tray_floor_y_px: number };
}
export type ZoneName = 'shelf' | 'tray' | 'top_bar' | 'buttons';
/** Положение ландшафта: «встряска» (ящик под стеллажом) или «работа» (ящик справа). */
export type LandscapePos = 'shake' | 'work';
export interface SlideData {
  forward_ms: number;
  reverse_ms: number;
  progress: { tray_y_until: number; tray_x_from: number; tray_x_span: number };
}
export interface OrientData {
  ref: [number, number];
  extra_w: Record<string, number | string>;
  extra_h: Record<string, number | string>;
  game: GameZonesData;
  game_v12?: GameV12Data;
  /** Ф2з: ландшафт — рабочее положение и запасы по ширине обоих положений */
  game_v12_work?: GameV12Data;
  extra_w_v12?: Record<string, number | string>;
  extra_w_v12_work?: Record<string, number | string>;
  slide?: SlideData;
}
export interface LayoutData {
  ref_screen: { portrait: [number, number]; landscape: [number, number] };
  layouts: {
    safe: { min_margin_px: number };
    lamp: { gap_to_shelf_px: number; cord_min_px: number; cord_max_px: number };
    transition_ms: number;
    /** R-34: отступ чипов целей от краёв верхней полосы, px */
    top_bar: { chip_inset_px: number };
    /** глаз камеры над верхом стеллажа для раскладки `game` (render3d.camera.eye_above_shelf_px) */
    eye_above_shelf_px?: number;
    portrait: OrientData;
    landscape: OrientData;
  };
}

export interface GameLayout {
  orientation: Orientation;
  /** css-пикселей в одном логическом: k = min(W / ref.w, H / ref.h) */
  k: number;
  /** окно целиком в логических px (стена, свет и виньетка заполняют его) */
  window: [number, number];
  /** безопасная зона в логических px: [x, y, w, h] */
  safe: Rect;
  /** сжатие группы, если безопасная зона у́же или ниже опорного экрана (≤ 1) */
  zoneScale: number;
  /** запас сверх опорного экрана в логических px (всегда ≥ 0) */
  extra: [number, number];
  zones: { shelf: Rect; tray: Rect; top_bar: Rect; buttons: Rect };
  lamp: { pivotX: number; pivotY: number; cord: number };
  /** множитель размера мира (стеллаж, ящик, книги, физика): zoneScale × world_scale; без v12 равен zoneScale */
  worldScale: number;
  /** глаз камеры над верхом стеллажа, логические px (уже с zoneScale) */
  eyeAbovePx: number;
  /** ящик перед кромкой досок (Ф2ж, портрет; Ф2з, ландшафт): ящик стоит в системе стеллажа */
  trayV12: boolean;
  /** глаз камеры по X, логические px (ландшафт v12: из данных, иначе середина окна) */
  eyeX: number;
  /** ось стеллажа (X) и верх стеллажа (Y) на плоскости фасада, логические px */
  anchor: [number, number];
  /** ящик в системе стеллажа (ландшафт v12): сдвиг оси и верх пола относительно низа стеллажа, px мира при масштабе 1; null — портрет и v11 */
  trayWorld: TrayWorld | null;
  /** положение ландшафта (портрет — null) */
  position: LandscapePos | null;
}
export interface TrayWorld {
  x: number;
  belowShelf: number;
}

const num = (v: number | string | undefined): number => (typeof v === 'number' ? v : 0);

export function pickOrientation(w: number, h: number): Orientation {
  return w > h ? 'landscape' : 'portrait'; // квадрат — портрет
}

/**
 * @param w ширина окна в css px
 * @param h высота окна в css px
 * @param insets отступы безопасной зоны в css px
 */
export function computeGameLayout(data: LayoutData, w: number, h: number, insets: SafeInsets = NO_INSETS, position: LandscapePos = 'work', slideCtx?: SlideContext): GameLayout {
  const orientation = pickOrientation(w, h);
  const base = data.layouts[orientation];
  // Портрет читает game_v12; ландшафт — game_v12 («встряска») или game_v12_work («работа»). Откат на `game` (v11) убран в Ф2и.
  let v12: GameV12Data;
  let o: OrientData;
  if (orientation === 'portrait') {
    if (!base.game_v12) throw new Error('layouts.portrait: нет game_v12');
    v12 = base.game_v12;
    o = { ...base, game: v12 };
  } else {
    if (!base.game_v12 || !base.game_v12_work || !base.extra_w_v12 || !base.extra_w_v12_work) throw new Error('layouts.landscape: нет game_v12, game_v12_work или extra_w_v12[_work]');
    v12 = position === 'work' ? base.game_v12_work : base.game_v12;
    o = { ...base, game: v12, extra_w: position === 'work' ? base.extra_w_v12_work : base.extra_w_v12 };
  }
  const land12 = orientation === 'landscape';
  const [rw, rh] = o.ref;
  const k = Math.min(w / rw, h / rh);
  const winW = w / k;
  const winH = h / k;
  const safe: Rect = [insets.left / k, insets.top / k, Math.max(0, (w - insets.left - insets.right) / k), Math.max(0, (h - insets.top - insets.bottom) / k)];
  const zoneScale = Math.min(1, safe[2] / rw, safe[3] / rh);
  const extraW = Math.max(0, safe[2] - rw * zoneScale);
  const extraH = Math.max(0, safe[3] - rh * zoneScale);

  // сдвиги зон по осям (в логических px, до масштаба zoneScale ничего не умножаем: запас уже в логических)
  const dx: Record<keyof GameLayout['zones'], number> = { shelf: 0, tray: 0, top_bar: 0, buttons: 0 };
  const dy: Record<keyof GameLayout['zones'], number> = { shelf: 0, tray: 0, top_bar: 0, buttons: 0 };
  let lampDx = 0;
  if (orientation === 'portrait') {
    const half = extraW * num(o.extra_w['left']);
    const lamp = num(o.extra_h['lamp']);
    const gap = num(o.extra_h['gap']);
    const bg = num(o.extra_h['buttons_gap']);
    for (const z of ['shelf', 'tray', 'top_bar', 'buttons'] as const) dx[z] = half;
    dy.top_bar = 0;
    dy.shelf = extraH * lamp;
    dy.tray = extraH * (lamp + gap);
    dy.buttons = extraH * (lamp + gap + bg);
    lampDx = half;
  } else {
    const fL = num(o.extra_w['left']);
    const fG = num(o.extra_w['gap']);
    const fR = num(o.extra_w['right']);
    // колонки положения (v12): слева — стеллаж (и ящик на «встряске»), справа — остальное; v11: стеллаж слева
    const cols = v12.columns ?? { left: ['shelf'] as ZoneName[], right: ['tray', 'top_bar', 'buttons'] as ZoneName[] };
    const g = o.game;
    // gap_max — предел самого промежутка между колонками (а не прироста): опорный уже занимает часть
    const leftEdge = Math.max(...cols.left.map((z) => g[z][0] + g[z][2]));
    const refGap = Math.min(...cols.right.map((z) => g[z][0])) - leftEdge;
    const gapMax = Math.max(0, num(o.extra_w['gap_max']) - refGap);
    const sum = fL + fG + fR || 1;
    let gapPart = (extraW * fG) / sum;
    let side = (extraW * fL) / sum;
    if (gapPart > gapMax) {
      // промежуток растёт до gap_max, дальше растут только поля
      gapPart = gapMax;
      side = (extraW - gapMax) * (fL / ((fL + fR) || 1));
    }
    for (const z of cols.left) dx[z] = side;
    for (const z of cols.right) dx[z] = side + gapPart;
    const top = extraH * num(o.extra_h['top']);
    for (const z of ['shelf', 'tray', 'top_bar', 'buttons'] as const) dy[z] = top;
    // лампа висит между колонками на «встряске» (v12) и над стеллажом в «работе»
    lampDx = land12 && position === 'shake' ? side + gapPart / 2 : side;
  }

  const place = (r: Rect, z: keyof GameLayout['zones']): Rect => [
    safe[0] + dx[z] + r[0] * zoneScale,
    safe[1] + dy[z] + r[1] * zoneScale,
    r[2] * zoneScale,
    r[3] * zoneScale,
  ];
  const zones = {
    shelf: place(o.game.shelf, 'shelf'),
    tray: place(o.game.tray, 'tray'),
    top_bar: place(o.game.top_bar, 'top_bar'),
    buttons: place(o.game.buttons, 'buttons'),
  };

  // Лампа: ось маятника — верх безопасной зоны; шнур = верх стеллажа − gap, в пределах min…max.
  const L = data.layouts.lamp;
  const pivotY = safe[1];
  const rule = o.game.lamp_cord_rule_v25;
  const cord = rule
    ? Math.min(L.cord_max_px, Math.max(rule.min_px, zones.tray[1] - rule.above_tray_px - rule.drop_px - pivotY))
    : Math.min(L.cord_max_px, Math.max(L.cord_min_px, zones.shelf[1] - L.gap_to_shelf_px - pivotY));
  const lamp = { pivotX: safe[0] + lampDx + (o.game.lamp_pivot_x_v24 ?? o.game.lamp_pivot_x) * zoneScale, pivotY, cord };

  const eyeAbovePx = v12.eye_above_shelf_px * zoneScale;
  const worldScale = zoneScale * (v12.world_scale);
  const anchor: [number, number] = [zones.shelf[0] + zones.shelf[2] / 2, zones.shelf[1]];
  let eyeX = winW / 2;
  let trayWorld: TrayWorld | null = null;
  if (land12) {
    // глаз камеры — из данных (R-22): над серединой левого блока (стеллаж + ящик) или окна
    if (v12.eye_x?.rule === 'left_block_center') {
      const z = v12.columns?.left ?? ['shelf'];
      eyeX = (Math.min(...z.map((n) => zones[n][0])) + Math.max(...z.map((n) => zones[n][0] + zones[n][2]))) / 2;
    }
    const wd = v12.world;
    const shelfH = v12.shelf[3] / v12.world_scale; // высота стеллажа, px мира при масштабе 1
    const belowShelf = wd ? wd.tray_floor_y_px - shelfH : 0;
    let tx = 0;
    if (position === 'work' && slideCtx) {
      // ось ящика: середина прямоугольника ящика из данных = проекция оси на плоскость переда
      const gF = projFactor(slideCtx, slideCtx.trayBackU + slideCtx.trayDepthU);
      const cx = zones.tray[0] + zones.tray[2] / 2;
      tx = ((cx - eyeX) / gF + eyeX - anchor[0]) / worldScale;
    }
    trayWorld = { x: tx, belowShelf };
  }
  return {
    orientation, k, window: [winW, winH], safe, zoneScale, extra: [extraW, extraH], zones, lamp, worldScale, eyeAbovePx,
    trayV12: true, eyeX, anchor, trayWorld, position: orientation === 'landscape' ? position : null,
  };
}

/** Числа камеры и ящика для проекции (style.json → render3d, config.json → tray). */
export interface SlideContext {
  cameraDistanceU: number;
  shelfFrontU: number;
  trayBackU: number;
  trayDepthU: number;
  innerWU: number;
  wallU: number;
  backHU: number;
  pxPerU: number;
  /** R-47 (v25): правило шнура лампы «работы»; на переезде шнур не ниже «верх ящика − above_tray_px − drop_px» (лампа не заходит в ящик на пути) */
  lampCordRule?: { above_tray_px: number; drop_px: number; min_px: number };
}
/** Во сколько раз плоскость на глубине z (u) крупнее фасада на экране. */
export function projFactor(c: SlideContext, z: number): number {
  return c.cameraDistanceU / (c.cameraDistanceU + c.shelfFrontU - z);
}

/** Наименьшее поле между зонами игры и краями безопасной зоны (логические px). */
export function minMargin(l: GameLayout): number {
  const [sx, sy, sw, sh] = l.safe;
  let m = Infinity;
  for (const r of Object.values(l.zones)) {
    m = Math.min(m, r[0] - sx, r[1] - sy, sx + sw - (r[0] + r[2]), sy + sh - (r[1] + r[3]));
  }
  return m;
}

export const easeInOut = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpRect = (a: Rect, b: Rect, t: number): Rect => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];

const scaleRect = (r: Rect, f: number): Rect => [r[0] * f, r[1] * f, r[2] * f, r[3] * f];

/**
 * Переезд между раскладками (geometry.layouts.transition_ms): зоны едут вместе с содержимым.
 * Раскладки считаются в своих логических px (k разный), поэтому исходная приводится к логическим px цели.
 * Ориентация, окно и k берутся у цели; t — уже со сглаживанием.
 */
export function blendLayouts(a0: GameLayout, b: GameLayout, t: number): GameLayout {
  const f = a0.k / b.k; // логический px источника → логический px цели
  const a: GameLayout = {
    ...a0,
    safe: scaleRect(a0.safe, f),
    zoneScale: a0.zoneScale * f,
    worldScale: a0.worldScale * f,
    eyeAbovePx: a0.eyeAbovePx * f,
    eyeX: a0.eyeX * f,
    anchor: [a0.anchor[0] * f, a0.anchor[1] * f],
    extra: [a0.extra[0] * f, a0.extra[1] * f],
    zones: {
      shelf: scaleRect(a0.zones.shelf, f),
      tray: scaleRect(a0.zones.tray, f),
      top_bar: scaleRect(a0.zones.top_bar, f),
      buttons: scaleRect(a0.zones.buttons, f),
    },
    lamp: { pivotX: a0.lamp.pivotX * f, pivotY: a0.lamp.pivotY * f, cord: a0.lamp.cord * f },
  };
  return {
    orientation: b.orientation,
    k: b.k,
    window: b.window,
    safe: lerpRect(a.safe, b.safe, t),
    zoneScale: lerp(a.zoneScale, b.zoneScale, t),
    worldScale: lerp(a.worldScale, b.worldScale, t),
    eyeAbovePx: lerp(a.eyeAbovePx, b.eyeAbovePx, t),
    trayV12: b.trayV12,
    // поворот окна: ящик и положение берутся у цели (при смене ориентации сцена доигрывает переезд в t = 0 / 1)
    eyeX: lerp(a.eyeX, b.eyeX, t),
    anchor: [lerp(a.anchor[0], b.anchor[0], t), lerp(a.anchor[1], b.anchor[1], t)],
    trayWorld: b.trayWorld,
    position: b.position,
    extra: [lerp(a.extra[0], b.extra[0], t), lerp(a.extra[1], b.extra[1], t)],
    zones: {
      shelf: lerpRect(a.zones.shelf, b.zones.shelf, t),
      tray: lerpRect(a.zones.tray, b.zones.tray, t),
      top_bar: lerpRect(a.zones.top_bar, b.zones.top_bar, t),
      buttons: lerpRect(a.zones.buttons, b.zones.buttons, t),
    },
    lamp: { pivotX: lerp(a.lamp.pivotX, b.lamp.pivotX, t), pivotY: lerp(a.lamp.pivotY, b.lamp.pivotY, t), cord: lerp(a.lamp.cord, b.lamp.cord, t) },
  };
}
