// Экраны оболочки — чистые функции (размер окна + состояние → View). Числа — geometry.layouts.<…> и style.json.
import type { GameLayout, LayoutData, Rect } from './layout';
import { emptyView, type ModelEl, type TextEl, type View } from './view';

/** Числа оформления из style.json, которые нужны видам (передаются параметром — слой не читает данные сам). */
export interface UiNumbers {
  depth: { ui_face: number; book_spine: number; shelf_front: number };
  overlay: { dim_depth_u: number; panel_depth_u: number; zoom_depth_u: number; dim_alpha: { pause: number; consent: number; zoom: number } };
  colors: { ink: string; on_accent: string; surface_dim: string };
  /** плитка уровня, px */
  tile: [number, number];
  /** издание: габариты, px (корешок) */
  rare: { w: number; h: number; depth_u: number; tier_depth_u: number };
  zoom: { yaw_rad: number; fit: number };
  /** толщины, u */
  icon_thick: number;
  star_thick: number;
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
    this.v.texts.push({ text: label, cx, cy, size: 15 * this.f.zs, weight: 700, color: accent ? this.n.colors.on_accent : this.n.colors.ink, alpha });
    this.v.hits.push({ id, rect: w });
  }
  /** круглая кнопка 32 px */
  round(id: string, cxL: number, cyL: number, icon: string | null, depth: number, label?: string): void {
    const [cx, cy] = this.f.p(cxL, cyL);
    this.model({ model: 'ui_round_surface', cx, cy, depth });
    if (icon) this.model({ model: icon, cx, cy, depth: depth + this.n.icon_thick });
    if (label) this.v.texts.push({ text: label, cx, cy, size: 12 * this.f.zs, weight: 700, color: this.n.colors.ink });
    this.v.hits.push({ id, rect: [cx - 16 * this.f.zs, cy - 16 * this.f.zs, 32 * this.f.zs, 32 * this.f.zs] });
  }
}

const dimOf = (n: UiNumbers, kind: 'pause' | 'consent' | 'zoom'): View['dim'] => ({ alpha: n.overlay.dim_alpha[kind], depth: n.overlay.dim_depth_u });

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
      const alpha = open ? undefined : 0.5;
      if (i + 1 === st.current && open) b.model({ model: 'ui_tile_rim', cx, cy, depth: face - 2, merge: true });
      b.model({ model: 'ui_tile_level', cx, cy, depth: face, alpha, merge: !open });
      const [nx, ny] = f.p(x + tw / 2, y + 26);
      b.v.texts.push({ text: String(i + 1), cx: nx, cy: ny, size: 24 * f.zs, weight: 700, color: n.colors.ink, alpha });
      if (open) {
        for (let k = 0; k < 3; k++) {
          const [sx, sy] = f.p(x + tw / 2 + (k - 1) * 15, y + 56);
          b.model({ model: k < stars ? 'icon_star' : 'icon_star_empty', cx: sx, cy: sy, depth: face + n.star_thick, scale: 13 / 20, merge: true });
        }
        b.hit(`level:${i + 1}`, f.r([x, y, tw, th]));
      } else {
        const [lx, ly] = f.p(x + tw / 2, y + 54);
        b.model({ model: 'icon_lock', cx: lx, cy: ly, depth: face + n.icon_thick, scale: 26 / 20, alpha, merge: true });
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
  const pd = n.overlay.panel_depth_u + 8;
  b.v.dim = dimOf(n, 'consent');
  const pr = f.r(panel);
  const [pcx, pcy] = center(pr);
  b.model({ model: 'ui_panel_pause', cx: pcx, cy: pcy, depth: pd, scale: 1 / f.zs });
  b.v.texts.push({ text: st.labels.language, cx: pcx, cy: pr[1] + 34 * f.zs, size: 15 * f.zs, weight: 700, color: n.colors.ink });
  const langs = Object.keys(st.labels.langNames);
  langs.forEach((code, i) => {
    const rc: Rect = [panel[0] + (panel[2] - 188) / 2, panel[1] + 70 + i * 56, 188, 44];
    b.button(`lang:${code}`, code === st.lang ? 'ui_button_accent_188' : 'ui_button_dim_188', rc, st.labels.langNames[code]!, pd + 14, code === st.lang);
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
  const pd = n.overlay.panel_depth_u + 8;
  const [pcx, pcy] = center(f.r(panel));
  b.model({ model: 'ui_panel_pause', cx: pcx, cy: pcy, depth: pd, scale: 1 / f.zs });
  const x = panel[0] + (panel[2] - 188) / 2;
  b.button('resume', 'ui_button_accent_188', [x, panel[1] + 24, 188, 44], st.labels.resume, pd + 14, true);
  b.button('restart', 'ui_button_dim_188', [x, panel[1] + 76, 188, 44], st.labels.restart, pd + 14, false);
  b.button('menu', 'ui_button_dim_188', [x, panel[1] + 128, 188, 44], st.labels.menu, pd + 14, false);
  b.round('sound', panel[0] + panel[2] / 2, panel[1] + 196, st.muted ? 'icon_mute' : 'icon_sound', pd + 14);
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
  const pd = n.overlay.panel_depth_u + 8;
  const pr = f.r(panel);
  const [pcx, pcy] = center(pr);
  b.model({ model: 'ui_panel_pause', cx: pcx, cy: pcy, depth: pd, scale: 1 / f.zs });
  b.v.texts.push({ text: st.title, cx: pcx, cy: pr[1] + 36 * f.zs, size: 16 * f.zs, weight: 700, color: n.colors.ink });
  b.v.texts.push({ text: st.body, cx: pcx, cy: pr[1] + 74 * f.zs, size: 13 * f.zs, weight: 400, color: n.colors.ink, maxW: 190 * f.zs });
  const x = panel[0] + (panel[2] - 188) / 2;
  b.button('confirm', 'ui_button_accent_188', [x, panel[1] + 108, 188, 44], st.yes, pd + 14, true);
  b.button('back', 'ui_button_dim_188', [x, panel[1] + 164, 188, 44], st.back, pd + 14, false);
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
  const pd = n.overlay.panel_depth_u + 8;
  const pr = f.r(panel);
  const [pcx, pcy] = center(pr);
  b.model({ model: 'ui_panel_pause', cx: pcx, cy: pcy, depth: pd, scale: 1 / f.zs });
  b.v.texts.push({ text: st.title, cx: pcx, cy: pr[1] + 52 * f.zs, size: 17 * f.zs, weight: 700, color: n.colors.ink });
  // строка не шире панели: переносится по словам в слое сцены (maxW), здесь — лимит ширины
  b.v.texts.push({ text: st.body, cx: pcx, cy: pr[1] + 104 * f.zs, size: 13 * f.zs, weight: 400, color: n.colors.ink, align: 'center', maxW: 190 * f.zs });
  b.button('to_menu', 'ui_button_accent_188', [panel[0] + (panel[2] - 188) / 2, panel[1] + 148, 188, 44], st.button, pd + 14, true);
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
  title: [number, number];
  counter: Rect;
  play: Rect;
  zoom_scale: number;
  plaque_x_px?: number;
  plaque_px: [number, number];
  plaque_below_px?: number;
}

export interface CollectionResult {
  view: View;
  /** центр издания на экране для крупного показа */
  zoomAt: [number, number, number] | null;
}

const SHELF_BOARD_PX = 12;
/** ширина доски в игре: просвет 315 + две боковины по 8 */
const BOARD_W_PX = 331;
const GAME_INNER_PX = 78;
const GAME_BACK_PX = 90;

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
  const sideDx = 315 / 2 + 4;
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
      const [lx, ly] = f.p(cxMid + sgn * (rows ? sideDx : secW / 2 - 4), floorY);
      b.model({ model: 'shelf_side', cx: lx, cy: ly, depth: front, merge: true, sy: scaleY });
    }
    const [kx, ky] = f.p(cxMid, floorY + SHELF_BOARD_PX);
    b.model({ model: 'shelf_back', cx: kx, cy: ky, depth: front - 60, merge: true, tint: fam.back, sy: (tierH + SHELF_BOARD_PX) / GAME_BACK_PX });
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
    const plx = rows ? x0 + (c.plaque_x_px ?? 14) + pw / 2 : cxMid;
    const ply = rows ? y0 + ph / 2 + 2 : y0 + sh + (c.plaque_below_px ?? 8) + ph / 2;
    const [px, py] = f.p(plx, ply);
    b.model({ model: 'ui_plaque', cx: px, cy: py, depth: n.depth.shelf_front + 8, merge: true });
    b.v.texts.push({ text: `${fam.name} · ${owned}/${fam.editions.length}`, cx: px, cy: py, size: 12 * f.zs, weight: 700, color: n.colors.ink });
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
  const [ttx, tty] = f.p(c.title[0], c.title[1]);
  b.v.texts.push({ text: st.title, cx: ttx, cy: tty, size: 18 * f.zs, weight: 700, color: n.colors.ink, align: 'left' });
  const [cnx, cny] = f.p(c.counter[0] + c.counter[2] / 2, c.counter[1] + c.counter[3] / 2);
  b.model({ model: 'ui_counter', cx: cnx, cy: cny, depth: face, merge: true });
  const total = st.families.reduce((a, x) => a + x.editions.length, 0);
  const got = st.families.reduce((a, x) => a + x.editions.filter((e) => e.owned).length, 0);
  b.v.texts.push({ text: `${got} / ${total}`, cx: cnx, cy: cny, size: 15 * f.zs, weight: 700, color: n.colors.ink });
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
  const k = Math.min(c.zoom_scale * n.zoom.fit, (rh * 0.8) / n.rare.h);
  const [cx, cy] = f.p(rw / 2, rh / 2 + (n.rare.h * k) / 2 - 8);
  b.model({ model: `rare_${id}`, cx, cy, depth: n.overlay.zoom_depth_u, scale: k, ry: n.zoom.yaw_rad });
  const [tx, ty] = f.p(rw / 2, rh / 2 + (n.rare.h * k) / 2 + 22);
  b.v.texts.push({ text: name, cx: tx, cy: ty, size: 16 * f.zs, weight: 700, color: '#FFF8EC', maxW: (rw - 40) * f.zs });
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
}

interface ResultLayout {
  divider: Rect;
  chance: [number, number];
  rare_buttons: Rect[];
  to_menu: Rect;
}

/** Блок редкого и «В меню» на панели результата; звёзды, чипы, «Дальше» и «Ещё раз» рисует Hud (Ф2в). */
export function resultExtrasView(data: LayoutData, l: GameLayout, st: ResultExtrasState, n: UiNumbers): View {
  const r = (orientData(data, l) as unknown as { result: ResultLayout }).result;
  const f = frameOf(data, l);
  const b = new B(f, n);
  const land = l.orientation === 'landscape';
  const d = n.overlay.panel_depth_u + 8 + 14;
  b.v.rects = [{ rect: f.r(r.divider), color: n.colors.surface_dim }];
  b.button('to_menu', land ? 'ui_button_surface_156' : 'ui_button_surface_126', r.to_menu, st.labels.toMenu, d, false);
  if (st.phase === 'offer' && st.chance !== null) {
    const [tx, ty] = f.p(r.chance[0], r.chance[1]);
    b.v.texts.push({ text: st.labels.chance, cx: tx, cy: ty, size: 15 * f.zs, weight: 700, color: n.colors.ink });
    const w = land ? '196' : '264';
    b.button('rare_open', `ui_button_accent_${w}`, r.rare_buttons[0]!, st.labels.open, d, true);
    if (st.adAvailable) b.button('rare_ad', `ui_button_dim_${w}`, r.rare_buttons[1]!, st.labels.ad, d, false);
  } else if (st.phase === 'revealed') {
    // TODO(gate): показ выпавшего издания в STYLE не описан: модель крупно в блоке редкого (масштаб — по месту, не collection.zoom_scale), название и подпись; макет — заявка «Стилю»
    const zone: Rect = land ? [r.rare_buttons[0]![0], 50, r.rare_buttons[0]![2], 260] : [48, 252, 264, 150];
    const k = land ? 0.95 : 0.5;
    const [mx, my] = f.p(zone[0] + zone[2] / 2, zone[1] + zone[3] - (land ? 40 : 30));
    if (st.edition) {
      b.model({ model: `rare_${st.edition.id}`, cx: mx, cy: my, depth: d + 20, scale: k, ry: n.zoom.yaw_rad });
      const [nx, ny] = f.p(zone[0] + zone[2] / 2, zone[1] + zone[3] - (land ? 14 : 12));
      b.v.texts.push({ text: st.edition.name, cx: nx, cy: ny, size: 14 * f.zs, weight: 700, color: n.colors.ink, maxW: zone[2] * f.zs });
      const [hx, hy] = f.p(zone[0] + zone[2] / 2, zone[1] + 10);
      b.v.texts.push({ text: st.labels.fresh, cx: hx, cy: hy, size: 13 * f.zs, weight: 700, color: n.colors.ink });
    } else {
      const [nx, ny] = f.p(zone[0] + zone[2] / 2, zone[1] + zone[3] / 2);
      b.v.texts.push({ text: st.labels.miss, cx: nx, cy: ny, size: 15 * f.zs, weight: 700, color: n.colors.ink });
    }
  }
  return b.v;
}
