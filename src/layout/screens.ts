// Экраны оболочки — чистые функции (размер окна + состояние → View). Числа — geometry.layouts.<…> и style.json.
import type { GameLayout, LayoutData, Rect } from './layout';
import { emptyView, type ModelEl, type TextEl, type View } from './view';

/** Числа оформления из style.json, которые нужны видам (передаются параметром — слой не читает данные сам). */
export interface UiNumbers {
  depth: { ui_face: number; book_spine: number; shelf_front: number };
  overlay: { dim_depth_u: number; panel_depth_u: number; dim_depth_u_v25?: number; panel_depth_u_v25?: number; zoom_depth_u: number; dim_alpha: { pause: number; consent: number; zoom: number } };
  colors: { ink: string; on_accent: string; surface_dim: string };
  /** плитка уровня, px */
  tile: [number, number];
  /** издание: габариты, px (корешок) */
  rare: { w: number; h: number; depth_u: number; tier_depth_u: number };
  zoom: { yaw_rad: number; fit: number };
  /** толщины, u */
  icon_thick: number;
  star_thick: number;
  /** ступени глубины (style.json → render3d.ui.steps), u */
  panel_lift: number;
  content_lift: number;
  collection_back: number;
  collection_plaque_lift: number;
  /** кегли, px при масштабе зон 1 (style.json → ui.font.sizes) */
  font: Record<'button' | 'level' | 'round_label' | 'plaque' | 'panel_title' | 'counter' | 'chance' | 'rare_miss' | 'consent_title' | 'zoom_name' | 'all_done_title' | 'screen_title' | 'screen_title_plaque' | 'body' | 'rare_fresh' | 'rare_name' | 'reveal_fresh', number>;
  /** показ выпавшего издания «Крупно» (geometry.layouts.result_reveal) */
  reveal: { dim_depth_u: number; model_dx_k: number };
  /** иконки: рамка модели и размеры на плитке, круглая кнопка (style.json → ui.icons, ui.size) */
  icon: { base: number; tile_star: number; tile_lock: number; round_button: number };
  /** смещения содержимого панелей (geometry.layouts.panel_content) */
  panel: PanelContent;
  /** номер, звёзды и замок на плитке уровня (geometry.layouts.level_tile) */
  levelTile: { number_y: number; stars_y: number; star_step_px: number; lock_y: number; locked_alpha: number };
  /** стеллаж в игре (geometry): просвет, боковина, доска, ярус */
  board: { inner_w_px: number; side_px: number; board_px: number; tier_inner_px: number };
  /** показ издания крупно (geometry.layouts.collection_zoom) */
  collectionZoom: { max_h: number; model_dy_px: number; name_dy_px: number; name_side_px: number };
  /** цвет текста поверх затемнения (ui.on_dim) */
  onDim: string;
}

export interface PanelContent {
  button: [number, number];
  pause: { buttons_y: number[]; sound_y: number };
  consent: { title_y: number; body_y: number; buttons_y: number[] };
  all_done: { title_y: number; body_y: number; button_y: number };
  lang: { title_y: number; first_y: number; step_y: number };
  body_max_w: number;
}

export interface Frame {
  zs: number;
  ox: number;
  oy: number;
  /** точка раскладки группы → окно */
  p: (x: number, y: number) => [number, number];
  /** прямоугольник раскладки группы → окно */
  r: (rc: Rect) => Rect;
}

type Orient = LayoutData['layouts']['portrait'];
const orientData = (data: LayoutData, l: GameLayout): Orient & Record<string, unknown> => data.layouts[l.orientation] as never;

/** Группа экрана по центру безопасной зоны (как у результата). */
export function frameOf(data: LayoutData, l: GameLayout): Frame {
  const [rw, rh] = data.layouts[l.orientation].ref;
  const zs = l.zoneScale;
  const ox = l.safe[0] + (l.safe[2] - rw * zs) / 2;
  const oy = l.safe[1] + (l.safe[3] - rh * zs) / 2;
  return { zs, ox, oy, p: (x, y) => [ox + x * zs, oy + y * zs], r: (rc) => [ox + rc[0] * zs, oy + rc[1] * zs, rc[2] * zs, rc[3] * zs] };
}

const center = (r: Rect): [number, number] => [r[0] + r[2] / 2, r[1] + r[3] / 2];

class B {
  v: View = emptyView();
  constructor(readonly f: Frame, readonly n: UiNumbers) {}
  model(m: Omit<ModelEl, 'scale'> & { scale?: number }): void {
    this.v.models.push({ ...m, scale: (m.scale ?? 1) * this.f.zs });
  }
  text(t: Omit<TextEl, 'size'> & { size: number }): void {
    this.v.texts.push({ ...t, size: t.size * this.f.zs });
  }
  hit(id: string, r: Rect): void {
    this.v.hits.push({ id, rect: r });
  }
  /** кнопка по прямоугольнику группы: модель, подпись, зона */
  button(id: string, model: string, rc: Rect, label: string, depth: number, accent: boolean, alpha?: number): void {
    const w = this.f.r(rc);
    const [cx, cy] = center(w);
    this.model({ model, cx, cy, depth, scale: 1 / this.f.zs, alpha });
    this.v.texts.push({ text: label, cx, cy, size: this.n.font.button * this.f.zs, weight: 700, color: accent ? this.n.colors.on_accent : this.n.colors.ink, alpha });
    this.v.hits.push({ id, rect: w });
  }
  /** круглая кнопка (ui.size.round_button) */
  round(id: string, cxL: number, cyL: number, icon: string | null, depth: number, label?: string): void {
    const [cx, cy] = this.f.p(cxL, cyL);
    this.model({ model: 'ui_round_surface', cx, cy, depth });
    if (icon) this.model({ model: icon, cx, cy, depth: depth + this.n.icon_thick });
    if (label) this.v.texts.push({ text: label, cx, cy, size: this.n.font.round_label * this.f.zs, weight: 700, color: this.n.colors.ink });
    const rr = this.n.icon.round_button;
    this.v.hits.push({ id, rect: [cx - (rr / 2) * this.f.zs, cy - (rr / 2) * this.f.zs, rr * this.f.zs, rr * this.f.zs] });
  }
}

/** R-47 (v25): пауза и окна согласия — перед ящиком (перёд 189 u) и книгой в руке (249 u): затемнение и панель на *_v25; нет ключей — прежние глубины. */
const dimDepth = (n: UiNumbers, kind: 'pause' | 'consent' | 'zoom'): number => (kind === 'zoom' ? undefined : n.overlay.dim_depth_u_v25) ?? n.overlay.dim_depth_u;
const panelDepth = (n: UiNumbers): number => n.overlay.panel_depth_u_v25 ?? n.overlay.panel_depth_u;
const dimOf = (n: UiNumbers, kind: 'pause' | 'consent' | 'zoom'): View['dim'] => ({ alpha: n.overlay.dim_alpha[kind], depth: dimDepth(n, kind) });

// ---------- меню ----------
export interface MenuState {
  stars: number[];
  open: boolean[];
  /** уровень, который начнёт «Играть» */
  current: number;
  muted: boolean;
  lang: string;
  langOpen: boolean;
  labels: { play: string; langNames: Record<string, string>; language: string };
}

export function menuView(data: LayoutData, l: GameLayout, st: MenuState, n: UiNumbers): View {
  const o = orientData(data, l) as unknown as { menu: { grid: { cols: number; origin: [number, number]; gap: [number, number] }; play: Rect; round_buttons: { y: number; cx: number[] } } };
  const m = o.menu;
  const f = frameOf(data, l);
  const b = new B(f, n);
  const [tw, th] = n.tile;
  const face = n.depth.ui_face;
  if (!st.langOpen) {
    st.stars.forEach((stars, i) => {
      const col = i % m.grid.cols;
      const row = Math.floor(i / m.grid.cols);
      const x = m.grid.origin[0] + col * (tw + m.grid.gap[0]);
      const y = m.grid.origin[1] + row * (th + m.grid.gap[1]);
      const open = st.open[i] ?? false;
      const [cx, cy] = f.p(x + tw / 2, y + th / 2);
      const alpha = open ? undefined : n.levelTile.locked_alpha;
      if (i + 1 === st.current && open) b.model({ model: 'ui_tile_rim', cx, cy, depth: face - 2, merge: true });
      b.model({ model: 'ui_tile_level', cx, cy, depth: face, alpha, merge: !open });
      const [nx, ny] = f.p(x + tw / 2, y + n.levelTile.number_y);
      b.v.texts.push({ text: String(i + 1), cx: nx, cy: ny, size: n.font.level * f.zs, weight: 700, color: n.colors.ink, alpha });
      if (open) {
        for (let k = 0; k < 3; k++) {
          const [sx, sy] = f.p(x + tw / 2 + (k - 1) * n.levelTile.star_step_px, y + n.levelTile.stars_y);
          b.model({ model: k < stars ? 'icon_star' : 'icon_star_empty', cx: sx, cy: sy, depth: face + n.star_thick, scale: n.icon.tile_star / n.icon.base, merge: true });
        }
        b.hit(`level:${i + 1}`, f.r([x, y, tw, th]));
      } else {
        const [lx, ly] = f.p(x + tw / 2, y + n.levelTile.lock_y);
        b.model({ model: 'icon_lock', cx: lx, cy: ly, depth: face + n.icon_thick, scale: n.icon.tile_lock / n.icon.base, alpha, merge: true });
      }
    });
    b.button('play', 'ui_button_accent_156', m.play, st.labels.play, face, true);
    const y = m.round_buttons.y;
    const [c0, c1, c2] = m.round_buttons.cx as [number, number, number];
    b.round('collection', c0, y, 'icon_collection', face);
    b.round('sound', c1, y, st.muted ? 'icon_mute' : 'icon_sound', face);
    b.round('lang', c2, y, null, face, st.lang.toUpperCase());
  } else {
    // список названий: панель по форме паузы, кнопки по языкам; нажатие мимо закрывает
    langPanel(b, data, l, st, n);
  }
  return b.v;
}

function langPanel(b: B, data: LayoutData, l: GameLayout, st: MenuState, n: UiNumbers): void {
  const o = orientData(data, l) as unknown as { pause: { panel: Rect } };
  const panel = o.pause.panel;
  const f = b.f;
  const pd = n.overlay.panel_depth_u + n.panel_lift;
  b.v.dim = dimOf(n, 'consent');
  const pr = f.r(panel);
  const [pcx, pcy] = center(pr);
  b.model({ model: 'ui_panel_pause', cx: pcx, cy: pcy, depth: pd, scale: 1 / f.zs });
  b.v.texts.push({ text: st.labels.language, cx: pcx, cy: pr[1] + n.panel.lang.title_y * f.zs, size: n.font.panel_title * f.zs, weight: 700, color: n.colors.ink });
  const langs = Object.keys(st.labels.langNames);
  langs.forEach((code, i) => {
    const [bw, bh] = n.panel.button;
    const rc: Rect = [panel[0] + (panel[2] - bw) / 2, panel[1] + n.panel.lang.first_y + i * n.panel.lang.step_y, bw, bh];
    b.button(`lang:${code}`, code === st.lang ? 'ui_button_accent_188' : 'ui_button_dim_188', rc, st.labels.langNames[code]!, pd + n.content_lift, code === st.lang);
  });
  b.hit('lang_close', [0, 0, 0, 0]);
}

// ---------- пауза и окна согласия ----------
export interface PauseState {
  muted: boolean;
  labels: { resume: string; restart: string; menu: string };
}

export function pauseView(data: LayoutData, l: GameLayout, st: PauseState, n: UiNumbers): View {
  const panel = (orientData(data, l) as unknown as { pause: { panel: Rect } }).pause.panel;
  const f = frameOf(data, l);
  const b = new B(f, n);
  b.v.dim = dimOf(n, 'pause');
  const pd = panelDepth(n) + n.panel_lift;
  const [pcx, pcy] = center(f.r(panel));
  b.model({ model: 'ui_panel_pause', cx: pcx, cy: pcy, depth: pd, scale: 1 / f.zs });
  const [bw, bh] = n.panel.button;
  const x = panel[0] + (panel[2] - bw) / 2;
  const [y0, y1, y2] = n.panel.pause.buttons_y as [number, number, number];
  b.button('resume', 'ui_button_accent_188', [x, panel[1] + y0, bw, bh], st.labels.resume, pd + n.content_lift, true);
  b.button('restart', 'ui_button_dim_188', [x, panel[1] + y1, bw, bh], st.labels.restart, pd + n.content_lift, false);
  b.button('menu', 'ui_button_dim_188', [x, panel[1] + y2, bw, bh], st.labels.menu, pd + n.content_lift, false);
  b.round('sound', panel[0] + panel[2] / 2, panel[1] + n.panel.pause.sound_y, st.muted ? 'icon_mute' : 'icon_sound', pd + n.content_lift);
  return b.v;
}

export interface ConfirmState {
  title: string;
  body: string;
  yes: string;
  back: string;
}

export function confirmView(data: LayoutData, l: GameLayout, st: ConfirmState, n: UiNumbers): View {
  const panel = (orientData(data, l) as unknown as { pause: { panel: Rect } }).pause.panel;
  const f = frameOf(data, l);
  const b = new B(f, n);
  b.v.dim = dimOf(n, 'consent');
  const pd = panelDepth(n) + n.panel_lift;
  const pr = f.r(panel);
  const [pcx, pcy] = center(pr);
  b.model({ model: 'ui_panel_pause', cx: pcx, cy: pcy, depth: pd, scale: 1 / f.zs });
  b.v.texts.push({ text: st.title, cx: pcx, cy: pr[1] + n.panel.consent.title_y * f.zs, size: n.font.consent_title * f.zs, weight: 700, color: n.colors.ink });
  b.v.texts.push({ text: st.body, cx: pcx, cy: pr[1] + n.panel.consent.body_y * f.zs, size: n.font.body * f.zs, weight: 400, color: n.colors.ink, maxW: n.panel.body_max_w * f.zs });
  const [bw, bh] = n.panel.button;
  const x = panel[0] + (panel[2] - bw) / 2;
  const [yc, yb] = n.panel.consent.buttons_y as [number, number];
  b.button('confirm', 'ui_button_accent_188', [x, panel[1] + yc, bw, bh], st.yes, pd + n.content_lift, true);
  b.button('back', 'ui_button_dim_188', [x, panel[1] + yb, bw, bh], st.back, pd + n.content_lift, false);
  return b.v;
}

// ---------- «Все уровни пройдены» ----------
export interface AllDoneState {
  title: string;
  body: string;
  button: string;
}

export function allDoneView(data: LayoutData, l: GameLayout, st: AllDoneState, n: UiNumbers): View {
  const panel = (orientData(data, l) as unknown as { pause: { panel: Rect } }).pause.panel;
  const f = frameOf(data, l);
  const b = new B(f, n);
  const pd = n.overlay.panel_depth_u + n.panel_lift;
  const pr = f.r(panel);
  const [pcx, pcy] = center(pr);
  b.model({ model: 'ui_panel_pause', cx: pcx, cy: pcy, depth: pd, scale: 1 / f.zs });
  b.v.texts.push({ text: st.title, cx: pcx, cy: pr[1] + n.panel.all_done.title_y * f.zs, size: n.font.all_done_title * f.zs, weight: 700, color: n.colors.ink });
  // строка не шире панели: переносится по словам в слое сцены (maxW), здесь — лимит ширины
  b.v.texts.push({ text: st.body, cx: pcx, cy: pr[1] + n.panel.all_done.body_y * f.zs, size: n.font.body * f.zs, weight: 400, color: n.colors.ink, align: 'center', maxW: n.panel.body_max_w * f.zs });
  b.button('to_menu', 'ui_button_accent_188', [panel[0] + (panel[2] - n.panel.button[0]) / 2, panel[1] + n.panel.all_done.button_y, n.panel.button[0], n.panel.button[1]], st.button, pd + n.content_lift, true);
  return b.v;
}

// ---------- загрузка ----------
export function loadingView(data: LayoutData, l: GameLayout, progress: number, n: UiNumbers): View {
  const bar = (orientData(data, l) as unknown as { loading: { bar: Rect } }).loading.bar;
  const f = frameOf(data, l);
  const b = new B(f, n);
  const p = Math.max(0, Math.min(1, progress));
  const [tcx, tcy] = f.p(bar[0] + bar[2] / 2, bar[1] + bar[3] / 2);
  b.model({ model: 'ui_bar_track', cx: tcx, cy: tcy, depth: n.depth.ui_face, alpha: 0.45 });
  if (p > 0) {
    const [fx, fy] = f.p(bar[0] + (bar[2] * p) / 2, bar[1] + bar[3] / 2);
    b.model({ model: 'ui_bar_fill', cx: fx, cy: fy, depth: n.depth.ui_face + 1, sx: p });
  }
  return b.v;
}

// ---------- «Моя полка» ----------
export interface ShelfFamily {
  family: string;
  /** цвет задника яруса — back первой темы семьи */
  back: string;
  /** подпись темы */
  name: string;
  editions: { id: string; owned: boolean }[];
  /** модель мелочи-украшения */
  trinket: string;
  /** ширина мелочи, px */
  trinketW: number;
}

export interface CollectionState {
  families: ShelfFamily[];
  title: string;
  playLabel: string;
  /** издание крупно */
  zoom: { id: string; name: string } | null;
}

/** Числа секции «Моя полка» из geometry.layouts.<…>.collection (опорные px группы). */
interface CollLayout {
  shelf: Rect;
  sections: 'rows' | 'columns';
  pitch_px?: number;
  section_w_px?: number;
  divider_px?: number;
  inner_px: number;
  rare_scale: number;
  first_slot_x: number;
  slot_step_px: number;
  item_x: number;
  item_scale: number;
  back: Rect;
  /** R-35 (v20): заголовок на плашке ui_plaque; прежний ключ title код не читает */
  title_plaque: { model: string; rect: Rect };
  counter: Rect;
  play: Rect;
  zoom_scale: number;
  plaque_x_px: number;
  plaque_px: [number, number];
  plaque_below_px: number;
  plaque_row_dy_px: number;
}

export interface CollectionResult {
  view: View;
  /** центр издания на экране для крупного показа */
  zoomAt: [number, number, number] | null;
}

export function collectionView(data: LayoutData, l: GameLayout, st: CollectionState, n: UiNumbers): View {
  const c = (orientData(data, l) as unknown as { collection: CollLayout }).collection;
  const f = frameOf(data, l);
  const b = new B(f, n);
  const face = n.depth.ui_face;
  const rows = c.sections === 'rows';
  const sec = st.families.length;
  const [sx0, sy0, sw, sh] = c.shelf;
  const pitch = rows ? c.pitch_px! : sh;
  const spine = n.depth.book_spine;

  // стеллаж: доски, боковины и задники растянуты по высоте яруса; задник — цвет темы яруса
  // размеры стеллажа игры — из geometry: ширина доски = просвет + две боковины, задник = ярус + доска
  const SHELF_BOARD_PX = n.board.board_px;
  const BOARD_W_PX = n.board.inner_w_px + 2 * n.board.side_px;
  const GAME_INNER_PX = n.board.tier_inner_px;
  const GAME_BACK_PX = n.board.tier_inner_px + n.board.board_px;
  const sideDx = n.board.inner_w_px / 2 + n.board.side_px / 2;
  const secW = rows ? sw : c.section_w_px!;
  const tierH = c.inner_px;
  const scaleY = tierH / GAME_INNER_PX;
  st.families.forEach((fam, i) => {
    const x0 = rows ? sx0 : sx0 + i * secW;
    const y0 = rows ? sy0 + i * pitch : sy0;
    const cxMid = x0 + secW / 2;
    const floorY = y0 + SHELF_BOARD_PX + tierH;
    const front = n.depth.shelf_front;
    // доска: начало модели — низ доски
    const [bx, by] = f.p(cxMid, y0 + SHELF_BOARD_PX);
    b.model({ model: 'shelf_board', cx: bx, cy: by, depth: front, merge: true, sx: secW / BOARD_W_PX });
    if (!rows) {
      const [dx, dy] = f.p(cxMid, floorY + SHELF_BOARD_PX);
      b.model({ model: 'shelf_board', cx: dx, cy: dy, depth: front, merge: true, sx: secW / BOARD_W_PX });
    }
    for (const sgn of [-1, 1]) {
      const [lx, ly] = f.p(cxMid + sgn * (rows ? sideDx : secW / 2 - n.board.side_px / 2), floorY);
      b.model({ model: 'shelf_side', cx: lx, cy: ly, depth: front, merge: true, sy: scaleY });
    }
    const [kx, ky] = f.p(cxMid, floorY + SHELF_BOARD_PX);
    b.model({ model: 'shelf_back', cx: kx, cy: ky, depth: front + n.collection_back, merge: true, tint: fam.back, sy: (tierH + SHELF_BOARD_PX) / GAME_BACK_PX });
    // издания: first_slot_x и item_x — левый край (как в плоском макете v4), начало модели — середина корешка
    const rw = n.rare.w * c.rare_scale;
    fam.editions.forEach((e, k) => {
      const exL = x0 + c.first_slot_x + k * c.slot_step_px;
      const [ex, ey] = f.p(exL + rw / 2, floorY);
      b.model({
        model: e.owned ? `rare_${e.id}` : 'rare_silhouette',
        cx: ex,
        cy: ey,
        depth: spine,
        scale: c.rare_scale,
        sz: Math.min(1, n.rare.tier_depth_u / (n.rare.depth_u * c.rare_scale)),
        tint: e.owned ? undefined : fam.back,
        merge: !e.owned,
      });
      if (e.owned) b.hit(`edition:${e.id}`, f.r([exL, floorY - n.rare.h * c.rare_scale, rw, n.rare.h * c.rare_scale]));
    });
    // мелочь-украшение справа
    const [tx, ty] = f.p(x0 + c.item_x + (fam.trinketW * c.item_scale) / 2, floorY);
    b.model({ model: fam.trinket, cx: tx, cy: ty, depth: spine, scale: c.item_scale, merge: true });
    // плашка «тема · n/4»
    const owned = fam.editions.filter((e) => e.owned).length;
    const [pw, ph] = c.plaque_px;
    const plx = rows ? x0 + c.plaque_x_px + pw / 2 : cxMid;
    const ply = rows ? y0 + ph / 2 + c.plaque_row_dy_px : y0 + sh + c.plaque_below_px + ph / 2;
    const [px, py] = f.p(plx, ply);
    b.model({ model: 'ui_plaque', cx: px, cy: py, depth: n.depth.shelf_front + n.collection_plaque_lift, merge: true });
    b.v.texts.push({ text: `${fam.name} · ${owned}/${fam.editions.length}`, cx: px, cy: py, size: n.font.plaque * f.zs, weight: 700, color: n.colors.ink });
  });
  // нижняя доска ряда
  if (rows) {
    const [bx, by] = f.p(sx0 + sw / 2, sy0 + sec * pitch + SHELF_BOARD_PX);
    b.model({ model: 'shelf_board', cx: bx, cy: by, depth: n.depth.shelf_front, merge: true });
  }
  // верх: «назад», заголовок, счётчик
  const [bkx, bky] = f.p(c.back[0] + c.back[2] / 2, c.back[1] + c.back[3] / 2);
  b.model({ model: 'ui_round_surface', cx: bkx, cy: bky, depth: face });
  b.model({ model: 'icon_back', cx: bkx, cy: bky, depth: face + n.icon_thick, merge: true });
  b.hit('back', f.r(c.back));
  // заголовок на плашке, на глубине счётчика (лицевая грань интерфейса), текст по центру плашки
  const [tpx, tpy, tpw, tph] = c.title_plaque.rect;
  const [ttx, tty] = f.p(tpx + tpw / 2, tpy + tph / 2);
  b.model({ model: c.title_plaque.model, cx: ttx, cy: tty, depth: face, merge: true });
  b.v.texts.push({ text: st.title, cx: ttx, cy: tty, size: n.font.screen_title_plaque * f.zs, weight: 700, color: n.colors.ink });
  const [cnx, cny] = f.p(c.counter[0] + c.counter[2] / 2, c.counter[1] + c.counter[3] / 2);
  b.model({ model: 'ui_counter', cx: cnx, cy: cny, depth: face, merge: true });
  const total = st.families.reduce((a, x) => a + x.editions.length, 0);
  const got = st.families.reduce((a, x) => a + x.editions.filter((e) => e.owned).length, 0);
  b.v.texts.push({ text: `${got} / ${total}`, cx: cnx, cy: cny, size: n.font.counter * f.zs, weight: 700, color: n.colors.ink });
  b.button('play', 'ui_button_accent_156x36', c.play, st.playLabel, face, true);
  if (st.zoom) b.v.dim = dimOf(n, 'zoom');
  return b.v;
}

/** Крупно: модель по центру безопасной зоны; масштаб — zoom_scale × fit, но не выше окна. */
export function zoomView(data: LayoutData, l: GameLayout, id: string, name: string, n: UiNumbers): View {
  const c = (orientData(data, l) as unknown as { collection: CollLayout }).collection;
  const f = frameOf(data, l);
  const b = new B(f, n);
  b.v.dim = dimOf(n, 'zoom');
  const [rw, rh] = data.layouts[l.orientation].ref;
  const Z = n.collectionZoom;
  const k = Math.min(c.zoom_scale * n.zoom.fit, (rh * Z.max_h) / n.rare.h);
  const [cx, cy] = f.p(rw / 2, rh / 2 + (n.rare.h * k) / 2 + Z.model_dy_px);
  b.model({ model: `rare_${id}`, cx, cy, depth: n.overlay.zoom_depth_u, scale: k, ry: n.zoom.yaw_rad });
  const [tx, ty] = f.p(rw / 2, rh / 2 + (n.rare.h * k) / 2 + Z.name_dy_px);
  b.v.texts.push({ text: name, cx: tx, cy: ty, size: n.font.zoom_name * f.zs, weight: 700, color: n.onDim, maxW: (rw - 2 * Z.name_side_px) * f.zs });
  b.hit('zoom_close', [0, 0, 0, 0]);
  return b.v;
}

// ---------- результат: блок редкого и «В меню» ----------
export interface ResultExtrasState {
  /** шанс 0…1; null — панели редкого нет (★, всё собрано) */
  chance: number | null;
  /** что показано: предложение или итог розыгрыша */
  phase: 'offer' | 'revealed' | 'none';
  /** выпавшее издание (revealed) */
  edition: { id: string; name: string } | null;
  /** кнопка «Реклама: двойной шанс» видна */
  adAvailable: boolean;
  labels: { chance: string; open: string; ad: string; toMenu: string; miss: string; fresh: string };
  /** R-44 п. 4: подпись при ★1 (нет шанса на редкое): тогда в блоке редкого — силуэт и подпись; null — блок пустой, как раньше */
  oneStar?: string | null;
}

interface ResultLayout {
  panel: Rect;
  divider: Rect;
  chance: [number, number];
  rare_buttons: Rect[];
  to_menu: Rect;
  /** блок показа выпавшего издания (R-33: rare_kept): зона, масштаб, привязки, подъём над кнопками */
  rare_kept: { zone: Rect; scale: number; model_bottom_px: number; name_bottom_px: number; fresh_y_px: number; lift_u: number };
  /** R-44 п. 4 (style v23): намёк на редкое при ★1 */
  one_star_v23?: { model: string; zone: Rect; scale: number; model_bottom_px: number; name_bottom_px: number; lift_u: number; font: 'rare_name'; lines_max: number; text_id: string };
  /** «Крупно» (R-33): масштаб и места от опорного экрана */
  reveal_v20: { scale: number; model_dy_px: number; fresh_above_px: number; name_dy_px: number; hint_dy_px: number };
}

/** Высота строки подписи — как в рисовании текста (scene/ui.ts: размер × 1,25). */
export const TEXT_LINE_K = 1.25;

/**
 * R-44 п. 4, Ф3и-1: места силуэта и подписи ★1 (px опорной группы). Зазор подписи до нижнего края карточки не меньше
 * отступа блока редкого от низа карточки (низ карточки − низ зоны блока: полей для него в style.json нет, вопрос «Стилю» в отчёте Ф3и).
 * Подпись считается на lines_max строк; силуэт стоит не ниже верха подписи.
 */
export function oneStarPlacement(
  panel: Rect,
  O: { zone: Rect; model_bottom_px: number; name_bottom_px: number; lines_max: number },
  fontSize: number,
): { gap: number; textCy: number; textTop: number; textBottom: number; modelBottom: number } {
  const zoneBottom = O.zone[1] + O.zone[3];
  const gap = Math.max(0, panel[1] + panel[3] - zoneBottom);
  const textH = O.lines_max * fontSize * TEXT_LINE_K;
  const textCy = Math.min(zoneBottom - O.name_bottom_px, panel[1] + panel[3] - gap - textH / 2);
  const textTop = textCy - textH / 2;
  const modelBottom = Math.min(zoneBottom - O.model_bottom_px, textTop);
  return { gap, textCy, textTop, textBottom: textCy + textH / 2, modelBottom };
}

/** Блок редкого и «В меню» на панели результата; звёзды, чипы, «Дальше» и «Ещё раз» рисует Hud (Ф2в). */
export function resultExtrasView(data: LayoutData, l: GameLayout, st: ResultExtrasState, n: UiNumbers): View {
  const r = (orientData(data, l) as unknown as { result: ResultLayout }).result;
  const f = frameOf(data, l);
  const b = new B(f, n);
  const land = l.orientation === 'landscape';
  const d = n.overlay.panel_depth_u + n.panel_lift + n.content_lift;
  b.v.rects = [{ rect: f.r(r.divider), color: n.colors.surface_dim }];
  b.button('to_menu', land ? 'ui_button_surface_156' : 'ui_button_surface_126', r.to_menu, st.labels.toMenu, d, false);
  if (st.phase === 'offer' && st.chance !== null) {
    const [tx, ty] = f.p(r.chance[0], r.chance[1]);
    b.v.texts.push({ text: st.labels.chance, cx: tx, cy: ty, size: n.font.chance * f.zs, weight: 700, color: n.colors.ink });
    const w = land ? '196' : '264';
    b.button('rare_open', `ui_button_accent_${w}`, r.rare_buttons[0]!, st.labels.open, d, true);
    if (st.adAvailable) b.button('rare_ad', `ui_button_dim_${w}`, r.rare_buttons[1]!, st.labels.ad, d, false);
  } else if (st.phase === 'none' && st.oneStar && r.one_star_v23) {
    // R-44 п. 4: ★1 — вместо пустого блока силуэт «?» и подпись (geometry.layouts.<о>.result.one_star_v23)
    const O = r.one_star_v23;
    const P = oneStarPlacement(r.panel, O, n.font[O.font]);
    const [mx, my] = f.p(O.zone[0] + O.zone[2] / 2, P.modelBottom);
    b.model({ model: O.model, cx: mx, cy: my, depth: d + O.lift_u, scale: O.scale });
    const [nx, ny] = f.p(O.zone[0] + O.zone[2] / 2, P.textCy);
    b.v.texts.push({ text: st.oneStar, cx: nx, cy: ny, size: n.font[O.font] * f.zs, weight: 700, color: n.colors.ink, maxW: O.zone[2] * f.zs });
  } else if (st.phase === 'revealed') {
    // блок редкого после показа «Крупно» — geometry.layouts.<о>.result.rare_kept (R-33)
    const K = r.rare_kept;
    const zone = K.zone;
    const [mx, my] = f.p(zone[0] + zone[2] / 2, zone[1] + zone[3] - K.model_bottom_px);
    if (st.edition) {
      b.model({ model: `rare_${st.edition.id}`, cx: mx, cy: my, depth: d + K.lift_u, scale: K.scale, ry: n.zoom.yaw_rad });
      const [nx, ny] = f.p(zone[0] + zone[2] / 2, zone[1] + zone[3] - K.name_bottom_px);
      b.v.texts.push({ text: st.edition.name, cx: nx, cy: ny, size: n.font.rare_name * f.zs, weight: 700, color: n.colors.ink, maxW: zone[2] * f.zs });
      const [hx, hy] = f.p(zone[0] + zone[2] / 2, zone[1] + K.fresh_y_px);
      b.v.texts.push({ text: st.labels.fresh, cx: hx, cy: hy, size: n.font.rare_fresh * f.zs, weight: 700, color: n.colors.ink });
    } else {
      const [nx, ny] = f.p(zone[0] + zone[2] / 2, zone[1] + zone[3] / 2);
      b.v.texts.push({ text: st.labels.miss, cx: nx, cy: ny, size: n.font.rare_miss * f.zs, weight: 700, color: n.colors.ink });
    }
  }
  return b.v;
}

/** Вид поверх вида: модели обоих (нижние — под затемнением), текст, зоны и затемнение — только верхнего. */
export function coverView(base: View, top: View): View {
  return { models: [...base.models, ...top.models], texts: top.texts, hits: top.hits, dim: top.dim };
}

// ---------- результат: показ выпавшего издания «Крупно» (R-33) ----------
export interface RevealState {
  edition: { id: string; name: string };
  labels: { fresh: string; hint: string };
}

/**
 * «Крупно»: затемнение перед панелью и ящиком, издание по центру крышкой к камере, над ним «Новое издание», под ним название и подсказка.
 * Модели панели результата остаются под затемнением (их даёт resultExtrasView — вызывающий кладёт их ниже), текст панели не рисуется,
 * нажатие — одно, «в любом месте» (reveal_close, зона нулевая → ловит всё окно). Числа — geometry.layouts.result_reveal и <о>.result.reveal_v20.
 */
export function revealView(data: LayoutData, l: GameLayout, st: RevealState, n: UiNumbers): View {
  const R = (orientData(data, l) as unknown as { result: ResultLayout }).result.reveal_v20;
  const f = frameOf(data, l);
  const b = new B(f, n);
  const [rw, rh] = data.layouts[l.orientation].ref;
  const h = n.rare.h * R.scale;
  const bottom = rh / 2 + h / 2 + R.model_dy_px;
  const [mx, my] = f.p(rw / 2 + n.reveal.model_dx_k * R.scale, bottom);
  b.v.dim = { alpha: n.overlay.dim_alpha.zoom, depth: n.reveal.dim_depth_u };
  b.model({ model: `rare_${st.edition.id}`, cx: mx, cy: my, depth: n.overlay.zoom_depth_u, scale: R.scale, ry: n.zoom.yaw_rad });
  const text = (s: string, y: number, size: number, weight: 400 | 700, maxW?: number): void => {
    const [tx, ty] = f.p(rw / 2, y);
    b.v.texts.push({ text: s, cx: tx, cy: ty, size: size * f.zs, weight, color: n.onDim, ...(maxW ? { maxW: maxW * f.zs } : {}) });
  };
  text(st.labels.fresh, bottom - h - R.fresh_above_px, n.font.reveal_fresh, 700);
  text(st.edition.name, bottom + R.name_dy_px, n.font.zoom_name, 700, rw - 2 * n.collectionZoom.name_side_px);
  text(st.labels.hint, bottom + R.hint_dy_px, n.font.body, 400);
  b.hit('reveal_close', [0, 0, 0, 0]);
  return b.v;
}

/**
 * Экран результата под «Крупно»: модели панели (кнопки) остаются под затемнением, издание из блока редкого — нет
 * (оно «вылетело» крупно; в блок вернётся после касания, rare_kept), текст панели и зоны закрыты.
 */
export function revealOverPanelView(data: LayoutData, l: GameLayout, extras: ResultExtrasState, reveal: RevealState, n: UiNumbers): View {
  const under = resultExtrasView(data, l, { ...extras, edition: null }, n);
  return coverView(under, revealView(data, l, reveal, n));
}
