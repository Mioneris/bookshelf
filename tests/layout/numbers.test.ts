// Ф2к: числа видов читаются из style.json v18 и равны прежним числам кода (сверка один раз);
// виды остались на тех же местах.
import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData, type Rect } from '../../src/layout/layout';
import { confirmView, frameOf, menuView, pauseView, resultExtrasView, zoomView, allDoneView } from '../../src/layout/screens';
import { uiNumbers as n } from '../../src/app/uiNumbers';
import { style } from '../../src/data/style';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const L = style.geometry.layouts;
type Orient = { pause: { panel: Rect }; result: { rare_buttons: Rect[]; rare_kept: { zone: Rect; scale: number; model_bottom_px: number; name_bottom_px: number; fresh_y_px: number; lift_u: number } } };
const orient = (o: 'portrait' | 'landscape'): Orient => L[o] as unknown as Orient;

describe('Ф2к: числа вида из данных = прежние числа кода', () => {
  it('кегли', () => {
    const f = style.ui.font.sizes;
    expect({ chip: f.chip, button: f.button, level: f.level, round_label: f.round_label, plaque: f.plaque, panel_title: f.panel_title, counter: f.counter, chance: f.chance, rare_miss: f.rare_miss, consent_title: f.consent_title, zoom_name: f.zoom_name, near_banner: f.near_banner, all_done_title: f.all_done_title, screen_title: f.screen_title, body: f.body, rare_fresh: f.rare_fresh, rare_name: f.rare_name, goal_banner: f.goal_banner }).toEqual({
      chip: 13, button: 15, level: 24, round_label: 12, plaque: 12, panel_title: 15, counter: 15, chance: 15, rare_miss: 15, consent_title: 16, zoom_name: 16, near_banner: 16, all_done_title: 17, screen_title: 18, body: 13, rare_fresh: 13, rare_name: 14, goal_banner: 14,
    });
  });
  it('панели, плитка, баннеры, чип цели, показ крупно', () => {
    expect(L.panel_content.button).toEqual([188, 44]);
    expect(L.panel_content.pause).toEqual({ buttons_y: [24, 76, 128], sound_y: 196 });
    expect(L.panel_content.consent).toEqual({ title_y: 36, body_y: 74, buttons_y: [108, 164] });
    expect(L.panel_content.all_done).toEqual({ title_y: 52, body_y: 104, button_y: 148 });
    expect(L.panel_content.lang).toEqual({ title_y: 34, first_y: 70, step_y: 56 });
    expect(L.panel_content.body_max_w).toBe(190);
    expect(L.level_tile).toMatchObject({ number_y: 26, stars_y: 56, star_step_px: 15, lock_y: 54, locked_alpha: 0.5 });
    expect(L.goal_banner).toMatchObject({ model: 'ui_button_dim_264', size_px: [264, 44], below_top_bar_px: 34, icon_dx_px: -112, text_dx_px: 10, text_max_w_px: 200, lift_u: 30 });
    expect(L.near_banner).toMatchObject({ pad_x_px: 28, h_px: 30, radius_px: 15, top_dy_px: -4, text_y_px: 11, color: '#FFF8EC', alpha: 0.94 });
    expect(L.goal_chip).toMatchObject({ icon_x_px: 6, pct_right_px: 10, pct_y: 0.36, bar_x_px: 32, bar_right_px: 10, bar_y: 0.74, bar_h_px: 4, track_alpha: 0.55, mark_r_px: 3, highlight_line_px: 2 });
    expect(L.collection_zoom).toMatchObject({ max_h: 0.8, model_dy_px: -8, name_dy_px: 22, name_side_px: 20 });
    expect(style.ui.on_dim).toBe('#FFF8EC');
    expect(style.ui.radius.chip).toBe(17);
    expect(style.ui.icons.use_px).toMatchObject({ chip: 20, tile_star: 13, tile_lock: 26 });
    expect(style.ui.size.round_button).toBe(32);
  });
  it('доска и задник «Моей полки» из geometry: 331 / 315 / 78 / 90 / 12', () => {
    expect(n.board.inner_w_px + 2 * n.board.side_px).toBe(331);
    expect(n.board.inner_w_px).toBe(315);
    expect(n.board.tier_inner_px).toBe(78);
    expect(n.board.tier_inner_px + n.board.board_px).toBe(90);
    expect(n.board.board_px).toBe(12);
    expect(n.board.inner_w_px / 2 + n.board.side_px / 2).toBe(315 / 2 + 4);
  });
  it('частицы, свечение и пульс', () => {
    const fx = style.motion.fx;
    expect(fx.max).toBe(96);
    expect(fx.lite_factor).toBe(0.5);
    expect(fx.dust).toMatchObject({ vx_px_s: [-6, 6], delay_ms: [0, 700], spawn_h: 0.8 });
    expect(fx.sheets).toMatchObject({ inset_px: 20, spawn_h: 0.6, delay_ms: [100, 600], rot_rad: [-1, 1], spin_rad_s: [-1.5, 1.5], phase_rad: [0, 6], sway_period_ms: 400 });
    expect(fx.impact_puff).toMatchObject({ vx_px_s: [-8, 8], vy_px_s: [-14, -4], grow: [0.5, 1.5] });
    expect(fx.sprite).toEqual({ px: 64, inner_px: 2, stops: [[0, 1], [0.6, 0.7], [1, 0]] });
    expect(style.render3d.depth_u.fx).toBe(70);
    expect(style.motion.finale).toMatchObject({ warm_depth_u: 100, warm_size_k: 1.4 });
    expect(style.motion.ui).toEqual(expect.objectContaining({ primary_pulse_amp: 0.03, primary_pulse_rad_ms: 220, star_pop_amp: 0.35, star_pop_settle: 0.3 }));
  });
});

describe('Ф2к: виды на прежних местах (окно 360×640 и 640×360)', () => {
  const win: [string, number, number, 'portrait' | 'landscape'][] = [['портрет', 360, 640, 'portrait'], ['ландшафт', 640, 360, 'landscape']];
  for (const [name, w, h, o] of win) {
    const l = computeGameLayout(data, w, h);
    const f = frameOf(data, l);
    const panel = orient(o).pause.panel;
    it(`${name}: пауза — кнопки +24 / +76 / +128, звук +196`, () => {
      const v = pauseView(data, l, { muted: false, labels: { resume: 'a', restart: 'b', menu: 'c' } }, n);
      const x = panel[0] + (panel[2] - 188) / 2;
      const hit = (id: string): Rect => v.hits.find((q) => q.id === id)!.rect;
      expect(hit('resume')).toEqual(expectedRect(f, [x, panel[1] + 24, 188, 44]));
      expect(hit('restart')).toEqual(expectedRect(f, [x, panel[1] + 76, 188, 44]));
      expect(hit('menu')).toEqual(expectedRect(f, [x, panel[1] + 128, 188, 44]));
      const sound = hit('sound');
      expect(sound[1] + sound[3] / 2).toBeCloseTo(f.p(0, panel[1] + 196)[1], 9);
      expect(sound[2]).toBeCloseTo(32 * f.zs, 9);
    });
    it(`${name}: согласие +108 / +164, заголовок +36 кегль 16, текст +74 кегль 13 до 190`, () => {
      const v = confirmView(data, l, { title: 't', body: 'b', yes: 'y', back: 'n' }, n);
      const x = panel[0] + (panel[2] - 188) / 2;
      expect(v.hits.find((q) => q.id === 'confirm')!.rect).toEqual(expectedRect(f, [x, panel[1] + 108, 188, 44]));
      expect(v.hits.find((q) => q.id === 'back')!.rect).toEqual(expectedRect(f, [x, panel[1] + 164, 188, 44]));
      const title = v.texts.find((q) => q.text === 't')!;
      const body = v.texts.find((q) => q.text === 'b')!;
      expect(title.size).toBeCloseTo(16 * f.zs, 9);
      expect(body.size).toBeCloseTo(13 * f.zs, 9);
      expect(body.maxW).toBeCloseTo(190 * f.zs, 9);
      expect(body.cy - title.cy).toBeCloseTo((74 - 36) * f.zs, 9);
    });
    it(`${name}: «Все пройдены» +52 / +104 / +148`, () => {
      const v = allDoneView(data, l, { title: 't', body: 'b', button: 'm' }, n);
      const x = panel[0] + (panel[2] - 188) / 2;
      expect(v.hits.find((q) => q.id === 'to_menu')!.rect).toEqual(expectedRect(f, [x, panel[1] + 148, 188, 44]));
      const [t, b] = [v.texts.find((q) => q.text === 't')!, v.texts.find((q) => q.text === 'b')!];
      expect(t.size).toBeCloseTo(17 * f.zs, 9);
      expect(b.cy - t.cy).toBeCloseTo((104 - 52) * f.zs, 9);
    });
    it(`${name}: плитка — номер +26 (24 px), звёзды +56 шаг 15, замок +54 (26/20), закрытые альфа 0,5`, () => {
      const stars = [3, 0];
      const open = [true, false];
      const v = menuView(data, l, { stars, open, current: 1, muted: false, lang: 'en', langOpen: false, labels: { play: 'p', language: 'l', langNames: { en: 'E' } } }, n);
      const num1 = v.texts.find((q) => q.text === '1')!;
      const num2 = v.texts.find((q) => q.text === '2')!;
      expect(num1.size).toBeCloseTo(24 * f.zs, 9);
      expect(num2.alpha).toBe(0.5);
      const star = v.models.filter((m) => m.model === 'icon_star');
      expect(star).toHaveLength(3);
      expect(star[1]!.cx - star[0]!.cx).toBeCloseTo(15 * f.zs, 9);
      expect(star[0]!.scale).toBeCloseTo((13 / 20) * f.zs, 9);
      expect(star[0]!.cy - num1.cy).toBeCloseTo((56 - 26) * f.zs, 9);
      const lock = v.models.find((m) => m.model === 'icon_lock')!;
      expect(lock.scale).toBeCloseTo((26 / 20) * f.zs, 9);
      expect(lock.alpha).toBe(0.5);
    });
    it(`${name}: блок редкого — зона rare_kept, масштаб, привязки как прежде`, () => {
      const K = orient(o).result.rare_kept;
      const land = o === 'landscape';
      // прежние числа кода
      const rb = orient(o).result.rare_buttons[0]!;
      const oldZone: Rect = land ? [rb[0], 50, rb[2], 260] : [48, 252, 264, 150];
      expect(K.zone).toEqual(oldZone);
      expect(K.scale).toBe(land ? 0.95 : 0.5);
      expect(K.model_bottom_px).toBe(land ? 40 : 30);
      expect(K.name_bottom_px).toBe(land ? 14 : 12);
      expect(K.fresh_y_px).toBe(10);
      expect(K.lift_u).toBe(20);
      const v = resultExtrasView(data, l, { chance: null, phase: 'revealed', edition: { id: 'wood_1', name: 'N' }, adAvailable: false, labels: { chance: 'c', open: 'o', ad: 'a', toMenu: 'm', miss: 'x', fresh: 'F' } }, n);
      const m = v.models.find((q) => q.model === 'rare_wood_1')!;
      const [mx, my] = f.p(oldZone[0] + oldZone[2] / 2, oldZone[1] + oldZone[3] - (land ? 40 : 30));
      expect([m.cx, m.cy]).toEqual([mx, my]);
      expect(m.scale).toBeCloseTo((land ? 0.95 : 0.5) * f.zs, 9);
      const nm = v.texts.find((q) => q.text === 'N')!;
      expect(nm.size).toBeCloseTo(14 * f.zs, 9);
      expect(nm.cy).toBeCloseTo(f.p(0, oldZone[1] + oldZone[3] - (land ? 14 : 12))[1], 9);
      const fresh = v.texts.find((q) => q.text === 'F')!;
      expect(fresh.size).toBeCloseTo(13 * f.zs, 9);
      expect(fresh.cy).toBeCloseTo(f.p(0, oldZone[1] + 10)[1], 9);
      const miss = resultExtrasView(data, l, { chance: null, phase: 'revealed', edition: null, adAvailable: false, labels: { chance: 'c', open: 'o', ad: 'a', toMenu: 'm', miss: 'x', fresh: 'F' } }, n);
      expect(miss.texts.find((q) => q.text === 'x')!.size).toBeCloseTo(15 * f.zs, 9);
    });
    it(`${name}: издание крупно — кегль 16, цвет #FFF8EC, подпись на +22, поля 20`, () => {
      const v = zoomView(data, l, 'wood_1', 'N', n);
      const t = v.texts.find((q) => q.text === 'N')!;
      expect(t.size).toBeCloseTo(16 * f.zs, 9);
      expect(t.color).toBe('#FFF8EC');
      const [rw] = data.layouts[o].ref;
      expect(t.maxW).toBeCloseTo((rw - 40) * f.zs, 9);
    });
  }
});

const expectedRect = (f: ReturnType<typeof frameOf>, rc: Rect): Rect => f.r(rc);
