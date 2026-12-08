import { describe, expect, it } from 'vitest';
// @ts-expect-error: .mjs без типов, интерфейс описан в d.mts рядом
import { loadAll, runAll } from '../../tools/check-data.mjs';
import { codeKeyRefs } from '../../tools/lib/locales-check.mjs';
import { licensedNames } from '../../tools/lib/audio-check.mjs';

type D = ReturnType<typeof loadAll>;
const fresh = (): D => structuredClone(loadAll()) as D;
const errs = (d: D): string[] => runAll(d) as string[];

describe('check:data — мутации', () => {
  it('чистые данные — без ошибок', () => {
    expect(errs(loadAll())).toEqual([]);
  });
  it('below_shelf_u: не число или ≤ 0', () => {
    for (const v of [0, -1, '222']) {
      const d = fresh();
      d.style.render3d.tray.below_shelf_u = v;
      expect(errs(d).some((e) => e.includes('below_shelf_u'))).toBe(true);
    }
  });
  it('render3d.tray.depth_u вернулся', () => {
    const d = fresh();
    d.style.render3d.tray.depth_u = 62;
    expect(errs(d).some((e) => e.includes('depth_u'))).toBe(true);
  });
  // config.json
  it('нет ключа верхнего уровня', () => {
    const d = fresh();
    delete d.config.cozy;
    expect(errs(d).some((e) => e.includes('cozy'))).toBe(true);
  });
  it('лишний ключ верхнего уровня', () => {
    const d = fresh();
    d.config.oops = 1;
    expect(errs(d).some((e) => e.includes('лишний ключ'))).toBe(true);
  });
  it('audio: финал и отклик на постановку — плохие значения (Ф3г)', () => {
    const bad: [string, (c: D['config']) => void][] = [
      ['audio.finale_gain', (c) => (c.audio.finale_gain = 1.2)],
      ['audio.finale_gain', (c) => (c.audio.finale_gain = '0.5')],
      ['audio.place_gain', (c) => (c.audio.place_gain = -0.1)],
      ['audio.place_gain', (c) => delete c.audio.place_gain],
      ['audio.place_sound', (c) => (c.audio.place_sound = 'book_nock')],
      ['audio.place_sound', (c) => (c.audio.place_sound = 'book_knock_1')],
      ['audio.place_sound', (c) => (c.audio.place_sound = 7)],
      ['audio.min_gap_ms.finale_glow', (c) => (c.audio.min_gap_ms.finale_glow = -1)],
      ['audio.min_gap_ms.finale_glow', (c) => delete c.audio.min_gap_ms.finale_glow],
      ['audio.sfx: нет finale_glow', (c) => (c.audio.sfx = c.audio.sfx.filter((s: string) => s !== 'finale_glow'))],
    ];
    for (const [key, mut] of bad) {
      const d = fresh();
      mut(d.config);
      expect(errs(d).some((e) => e.includes(key)), key).toBe(true);
    }
    const ok = fresh();
    ok.config.audio.finale_gain = 0;
    ok.config.audio.place_gain = 1;
    ok.config.audio.min_gap_ms.finale_glow = 0;
    expect(errs(ok).filter((e) => e.startsWith('audio'))).toEqual([]);
  });
  it('junction: плохие значения (Ф3н)', () => {
    const bad: [string, (c: D['config']) => void][] = [
      ['junction.show', (c) => (c.junction.show = 'before')],
      ['junction.show', (c) => delete c.junction.show],
      ['junction.from_level', (c) => (c.junction.from_level = 0)],
      ['junction.from_level', (c) => (c.junction.from_level = 1.5)],
      ['junction.cozy_steps_max', (c) => (c.junction.cozy_steps_max = -1)],
      ['junction.cozy_steps_max', (c) => (c.junction.cozy_steps_max = '2')],
      ['junction.preview', (c) => (c.junction.preview = true)],
      ['junction', (c) => delete c.junction],
    ];
    for (const [key, mut] of bad) {
      const d = fresh();
      mut(d.config);
      expect(errs(d).some((e) => e.includes(key)), key).toBe(true);
    }
    const ok = fresh();
    ok.config.junction.show = 'off';
    ok.config.junction.cozy_steps_max = 0;
    expect(errs(ok)).toEqual([]);
  });
  it('ui, tutorial, audio.fallback_effect_ms: плохие значения (Ф2к)', () => {
    const bad: [string, (c: D['config']) => void][] = [
      ['ui.banner_ms', (c) => (c.ui.banner_ms = 0)],
      ['ui.near_banner_ms', (c) => (c.ui.near_banner_ms = -1)],
      ['ui.near_highlight_ms', (c) => (c.ui.near_highlight_ms = '1500')],
      ['tutorial.hand_period_ms', (c) => (c.tutorial.hand_period_ms = 0)],
      ['tutorial.hand_pause', (c) => (c.tutorial.hand_pause = 0.6)],
      ['tutorial.hand_pause', (c) => (c.tutorial.hand_pause = -0.1)],
      ['audio.fallback_effect_ms', (c) => (c.audio.fallback_effect_ms = 0)],
      ['ui', (c) => delete c.ui],
      ['tutorial', (c) => delete c.tutorial],
    ];
    for (const [key, mut] of bad) {
      const d = fresh();
      mut(d.config);
      expect(errs(d).some((e) => e.includes(key)), key).toBe(true);
    }
    const ok = fresh();
    ok.config.tutorial.hand_pause = 0;
    expect(errs(ok)).toEqual([]);
  });
  it('числа вида style.json v18: плохие значения (Ф2к)', () => {
    type S = D['style'];
    const bad: [string, (s: S) => void][] = [
      ['render3d.depth_u.hand_drag', (s) => (s.render3d.depth_u.hand_drag = 0)],
      ['motion.fx.max', (s) => (s.motion.fx.max = 96.5)],
      ['motion.fx.lite_factor', (s) => (s.motion.fx.lite_factor = 2)],
      ['motion.fx.dust.vx_px_s', (s) => (s.motion.fx.dust.vx_px_s = [6, -6])],
      ['motion.fx.sheets.sway_period_ms', (s) => delete s.motion.fx.sheets.sway_period_ms],
      ['motion.fx.impact_puff.grow', (s) => (s.motion.fx.impact_puff.grow = [0.5])],
      ['motion.fx.sprite.stops', (s) => (s.motion.fx.sprite.stops = [[1, 1], [0, 0]])],
      ['motion.ui.primary_pulse_rad_ms', (s) => (s.motion.ui.primary_pulse_rad_ms = 0)],
      ['motion.finale.warm_size_k', (s) => (s.motion.finale.warm_size_k = '1,4')],
      ['ui.on_dim', (s) => (s.ui.on_dim = 'белый')],
      ['ui.font.sizes.goal_banner', (s) => (s.ui.font.sizes.goal_banner = 0)],
      ['ui.icons.use_px.hand', (s) => (s.ui.icons.use_px.hand = -44)],
      ['panel_content.button', (s) => (s.geometry.layouts.panel_content.button = [188])],
      ['panel_content.pause.buttons_y', (s) => (s.geometry.layouts.panel_content.pause.buttons_y = 24)],
      ['level_tile.locked_alpha', (s) => (s.geometry.layouts.level_tile.locked_alpha = 1.5)],
      ['goal_banner.size_px', (s) => (s.geometry.layouts.goal_banner.size_px = [264, 0])],
      ['near_banner.color', (s) => (s.geometry.layouts.near_banner.color = 'FFF8EC')],
      ['goal_chip.bar_y', (s) => (s.geometry.layouts.goal_chip.bar_y = 2)],
      ['collection_zoom.max_h', (s) => (s.geometry.layouts.collection_zoom.max_h = 0)],
      ['portrait.result.rare_kept.zone', (s) => (s.geometry.layouts.portrait.result.rare_kept.zone = [48, 252, 0, 150])],
      ['landscape.result.rare_kept.scale', (s) => (s.geometry.layouts.landscape.result.rare_kept.scale = 0)],
      ['rare_reveal', (s) => (s.geometry.layouts.portrait.result.rare_reveal = {})],
      ['collection_trinkets.kids', (s) => (s.geometry.layouts.collection_trinkets.kids = 7)],
    ];
    for (const [key, mut] of bad) {
      const d = fresh();
      mut(d.style);
      expect(errs(d).some((e) => e.includes(key)), key).toBe(true);
    }
  });
  it('ads.noEventMs и ads.openMs > 0 (config v8)', () => {
    for (const k of ['noEventMs', 'openMs']) {
      for (const v of [0, -1, '2000', undefined]) {
        const d = fresh();
        if (v === undefined) delete d.config.ads[k];
        else d.config.ads[k] = v;
        expect(errs(d).some((e) => e.includes(`ads.${k}`) || e.includes(`ads: ${k}`) || e.includes(k)), `${k}=${String(v)}`).toBe(true);
      }
    }
  });
  it('ключи R-34 (v19): тип и диапазон', () => {
    type S = D['style'];
    const bad: [string, (s: S) => void][] = [
      ['steps.icon_thick_u', (s) => (s.render3d.ui.steps.icon_thick_u = 0)],
      ['steps.star_thick_u', (s) => (s.render3d.ui.steps.star_thick_u = '2,6')],
      ['steps.panel_lift_u', (s) => delete s.render3d.ui.steps.panel_lift_u],
      ['steps.content_lift_u', (s) => (s.render3d.ui.steps.content_lift_u = -14)],
      ['steps.text_lift_u', (s) => (s.render3d.ui.steps.text_lift_u = 0)],
      ['steps.collection_back_u', (s) => (s.render3d.ui.steps.collection_back_u = 60)],
      ['steps.collection_plaque_lift_u', (s) => (s.render3d.ui.steps.collection_plaque_lift_u = null)],
      ['top_bar.chip_inset_px', (s) => (s.geometry.layouts.top_bar.chip_inset_px = 0)],
      ['slot_hint.lift_px', (s) => delete s.geometry.layouts.slot_hint.lift_px],
      ['portrait.collection.plaque_x_px', (s) => delete s.geometry.layouts.portrait.collection.plaque_x_px],
      ['landscape.collection.plaque_below_px', (s) => (s.geometry.layouts.landscape.collection.plaque_below_px = -1)],
      ['portrait.collection.plaque_row_dy_px', (s) => (s.geometry.layouts.portrait.collection.plaque_row_dy_px = 'x')],
    ];
    for (const [key, mut] of bad) {
      const d = fresh();
      mut(d.style);
      expect(errs(d).some((e) => e.includes(key)), key).toBe(true);
    }
  });
  it('goal_banner.size_px = размер модели в каталоге (допуск 0,5 px)', () => {
    for (const size of [[264, 45], [270, 44], [263.4, 44]]) {
      const d = fresh();
      d.style.geometry.layouts.goal_banner.size_px = size;
      expect(errs(d).some((e) => e.includes('goal_banner.size_px')), String(size)).toBe(true);
    }
    const ok = fresh();
    ok.style.geometry.layouts.goal_banner.size_px = [264.4, 43.6]; // в допуске
    expect(errs(ok)).toEqual([]);
    // размер модели в каталоге изменился — расхождение ловится
    const d = fresh();
    for (const f of d.files) if (f.catalog.models.ui_button_dim_264) f.catalog.models.ui_button_dim_264.w_u *= 1.1;
    expect(errs(d).some((e) => e.includes('goal_banner.size_px'))).toBe(true);
  });
  it('collection_trinkets: id мелочи должен быть в items.list; своя мелочь на семью', () => {
    const d = fresh();
    d.style.geometry.layouts.collection_trinkets.wood = 'нет_такой';
    expect(errs(d).some((e) => e.includes('collection_trinkets.wood'))).toBe(true);
    const d2 = fresh();
    delete d2.style.geometry.layouts.collection_trinkets.study;
    expect(errs(d2).some((e) => e.includes('collection_trinkets.study'))).toBe(true);
  });
  it('порог звезды убывает', () => {
    const d = fresh();
    d.config.levels[0].stars[2].color = 0.5;
    expect(errs(d).some((e) => e.includes('убывает'))).toBe(true);
  });
  it('набор не влезает', () => {
    const d = fresh();
    d.config.levels[0].books = 40;
    expect(errs(d).some((e) => e.includes('не влезает'))).toBe(true);
  });
  it('aligned без совпадения оттенков и ярусов', () => {
    const d = fresh();
    d.config.levels[5].hues = 3;
    expect(errs(d).some((e) => e.includes('aligned'))).toBe(true);
  });
  it('цель с неизвестным ключом звезды', () => {
    const d = fresh();
    d.config.levels[0].stars[1].height = 0.9;
    expect(errs(d).some((e) => e.includes('не цель уровня'))).toBe(true);
  });
  it('mags + comics > books; items > списка', () => {
    const d = fresh();
    d.config.levels[3].mags = 20;
    d.config.levels[4].items = 99;
    const e = errs(d);
    expect(e.some((x) => x.includes('mags + comics'))).toBe(true);
    expect(e.some((x) => x.includes('items >'))).toBe(true);
  });
  it('вес уюта, диапазоны, release', () => {
    const d = fresh();
    d.config.cozy.w_fill = 0.5;
    d.config.tray.release.vy_u_s = [9, 1];
    d.config.rare.p_cap = 2;
    const e = errs(d);
    expect(e.some((x) => x.includes('веса'))).toBe(true);
    expect(e.some((x) => x.includes('vy_u_s'))).toBe(true);
    expect(e.some((x) => x.includes('p_cap'))).toBe(true);
  });
  // необязательные ключи света (Ф2е, R-19)
  it('ключи света: отсутствие — не ошибка, число 0…2 принимается', () => {
    const d = fresh();
    d.style.render3d.ui.screens.menu.hemisphere = 0.6;
    d.style.render3d.ui.screens.pause = { env: 0.5 };
    d.style.themes.wood_light.exposure = 0.9;
    expect(errs(d)).toEqual([]);
  });
  it('ключи света: вне 0…2 и не число — ошибка', () => {
    const d = fresh();
    d.style.render3d.ui.screens.result.env = 2.5;
    d.style.themes.wood.exposure = '1';
    const e = errs(d);
    expect(e.some((x) => x.includes('screens.result.env'))).toBe(true);
    expect(e.some((x) => x.includes('themes.wood.exposure'))).toBe(true);
  });
  // правка Ф3г: config v12 (пыль, мелочи, фон кучи) и style v22 (beam_direct_k, layers)
  it('audio v12: плохие значения — ошибка, граничные — принимаются', () => {
    const bad: [string, (c: D['config']) => void][] = [
      ['audio.dust_sound', (c) => (c.audio.dust_sound = 'nope')],
      ['audio.dust_sound', (c) => delete c.audio.dust_sound],
      ['audio.dust_gain', (c) => (c.audio.dust_gain = 1.1)],
      ['audio.item_drop_gain', (c) => (c.audio.item_drop_gain = -0.1)],
      ['audio.bed_gain', (c) => (c.audio.bed_gain = '0.1')],
      ['audio.max_voices.dust_puff', (c) => (c.audio.max_voices.dust_puff = 1.5)],
      ['audio.max_voices.item_drop', (c) => delete c.audio.max_voices.item_drop],
      ['audio.max_voices.heap_bed', (c) => (c.audio.max_voices.heap_bed = -1)],
      ['audio.min_gap_ms.dust_puff', (c) => (c.audio.min_gap_ms.dust_puff = -1)],
      ['audio.min_gap_ms.item_drop', (c) => (c.audio.min_gap_ms.item_drop = 1.5)],
      ['audio.min_gap_ms.heap_bed', (c) => delete c.audio.min_gap_ms.heap_bed],
      ['audio.sfx: нет heap_bed', (c) => (c.audio.sfx = c.audio.sfx.filter((s: string) => s !== 'heap_bed'))],
    ];
    for (const [key, mut] of bad) {
      const d = fresh();
      mut(d.config);
      expect(errs(d).some((e) => e.includes(key)), key).toBe(true);
    }
    const ok = fresh();
    ok.config.audio.dust_gain = 0;
    ok.config.audio.bed_gain = 1;
    ok.config.audio.max_voices.heap_bed = 0;
    ok.config.audio.min_gap_ms.dust_puff = 0;
    expect(errs(ok)).toEqual([]);
  });
  it('style v22: beam_direct_k 0…1 и profiles.<p>.layers boolean — необязательные', () => {
    const ok = fresh();
    ok.style.themes.wood.beam_direct_k = 0.5;
    ok.style.render3d.profiles.lite.layers = true;
    expect(errs(ok)).toEqual([]);
    const d = fresh();
    d.style.themes.wood.beam_direct_k = 1.5;
    d.style.themes.wood_light.beam_direct_k = '1';
    d.style.render3d.profiles.lite.layers = 'yes';
    const e = errs(d);
    expect(e.some((x) => x.includes('themes.wood.beam_direct_k'))).toBe(true);
    expect(e.some((x) => x.includes('themes.wood_light.beam_direct_k'))).toBe(true);
    expect(e.some((x) => x.includes('profiles.lite.layers'))).toBe(true);
  });
  it('style v23 и config v13 (R-44): границы env_k, bloom_threshold, in_hand_v23, place_v23, depth_u, haze_*', () => {
    const ok = fresh();
    ok.style.themes.wood_light.env_k = 0.1;
    ok.style.themes.wood_light.bloom_threshold = 4;
    expect(errs(ok)).toEqual([]);
    const bad: [string, (d: D) => void][] = [
      ['themes.wood_light.env_k', (d) => (d.style.themes.wood_light.env_k = 1.2)],
      ['themes.wood_light.env_k', (d) => (d.style.themes.wood_light.env_k = 0.05)],
      ['themes.kids_rainbows.bloom_threshold', (d) => (d.style.themes.kids_rainbows.bloom_threshold = 0.9)],
      ['themes.kids_rainbows.bloom_threshold', (d) => (d.style.themes.kids_rainbows.bloom_threshold = '1.6')],
      ['geometry.in_hand_v23.lift_ms', (d) => (d.style.geometry.in_hand_v23.lift_ms = 'x')],
      ['geometry.in_hand_v23.shadow.alpha', (d) => (d.style.geometry.in_hand_v23.shadow.alpha = 2)],
      ['geometry.in_hand_v23.shadow.offset_px', (d) => (d.style.geometry.in_hand_v23.shadow.offset_px = [1])],
      ['motion.place_v23.z_until', (d) => (d.style.motion.place_v23.z_until = 0)],
      ['motion.place_v23.flight_ms', (d) => delete d.style.motion.place_v23.flight_ms],
      ['render3d.depth_u.hand_front_v23', (d) => (d.style.render3d.depth_u.hand_front_v23 = 100)],
      ['render3d.depth_u.tutorial_hand_front_v23', (d) => (d.style.render3d.depth_u.tutorial_hand_front_v23 = 'a')],
      ['lamp_pivot_x_v24', (d) => (d.style.geometry.layouts.landscape.game_v12_work.lamp_pivot_x_v24 = 'x')],
      ['lamp_pivot_x_v24', (d) => (d.style.geometry.layouts.landscape.game_v12_work.lamp_pivot_x_v24 = 200)],
      ['lamp_pivot_x_v24', (d) => (d.style.geometry.layouts.landscape.game_v12_work.lamp_pivot_x_v24 = 400)],
      ['keyframes_lamp_v24', (d) => (d.style.geometry.layouts.landscape.slide.keyframes_lamp_v24[3].t = 0.05)],
      ['keyframes_lamp_v24', (d) => (d.style.geometry.layouts.landscape.slide.keyframes_lamp_v24[3].lamp_pivot_x = 500)],
      ['keyframes_lamp_v24', (d) => (d.style.geometry.layouts.landscape.slide.keyframes_lamp_v24[10].t = 0.9)],
      ['lamp_cord_rule_v25', (d) => delete d.style.geometry.layouts.landscape.game_v12_work.lamp_cord_rule_v25.drop_px],
      ['lamp_cord_rule_v25', (d) => (d.style.geometry.layouts.landscape.game_v12_work.lamp_cord_rule_v25.min_px = 5)],
      ['lamp_cord_rule_v25', (d) => (d.style.geometry.layouts.landscape.game_v12_work.lamp_cord_rule_v25.above_tray_px = 'x')],
      ['keyframes_lamp_cord_v25', (d) => (d.style.geometry.layouts.landscape.slide.keyframes_lamp_cord_v25[3].t = 0.05)],
      ['keyframes_lamp_cord_v25', (d) => (d.style.geometry.layouts.landscape.slide.keyframes_lamp_cord_v25[10].t = 0.9)],
      ['keyframes_lamp_cord_v25', (d) => (d.style.geometry.layouts.landscape.slide.keyframes_lamp_cord_v25[2].cord_px = 'x')],
      ['dim_depth_u_v25', (d) => (d.style.render3d.ui.overlay.dim_depth_u_v25 = 200)],
      ['dim_depth_u_v25', (d) => (d.style.render3d.ui.overlay.dim_depth_u_v25 = 265)],
      ['panel_depth_u_v25', (d) => (d.style.render3d.ui.overlay.panel_depth_u_v25 = 251)],
      ['panel_depth_u_v25', (d) => (d.style.render3d.ui.overlay.panel_depth_u_v25 = 'x')],
      ['release.shots.haze_level', (d) => (d.config.release.shots.haze_level = 300)],
      ['release.shots.haze_max', (d) => (d.config.release.shots.haze_max = 2)],
      ['release.shots.haze_max', (d) => delete d.config.release.shots.haze_max],
    ];
    for (const [where, mutate] of bad) {
      const d = fresh();
      mutate(d);
      expect(errs(d).some((x) => x.includes(where)), where).toBe(true);
    }
  });
  // общие ключи
  it('thickness_u расходится со style.json', () => {
    const d = fresh();
    d.config.geometry.thickness_u = [24, 32, 44];
    d.config.kinds.book.w_u = [24, 32, 44];
    expect(errs(d).some((e) => e.includes('thickness_u'))).toBe(true);
  });
  it('editions_per_family расходится', () => {
    const d = fresh();
    d.config.rare.editions_per_family = 3;
    expect(errs(d).some((e) => e.includes('editions_per_family'))).toBe(true);
  });
  it('семья темы не из theme_families', () => {
    const d = fresh();
    d.config.levels[0].theme = 'space';
    expect(errs(d).some((e) => e.includes('space'))).toBe(true);
  });
  it('ширина мелочи расходится со style.json', () => {
    const d = fresh();
    d.config.items.list[0].w_u += 2;
    expect(errs(d).some((e) => e.includes('w_u'))).toBe(true);
  });
  // locales
  it('ключ есть в en, нет в ru', () => {
    const d = fresh();
    delete d.ru['my_shelf'];
    expect(errs(d).some((e) => e.includes('my_shelf'))).toBe(true);
  });
  it('пустое значение', () => {
    const d = fresh();
    d.en['ui.shake'] = ' ';
    expect(errs(d).some((e) => e.includes('пустое'))).toBe(true);
  });
  it('нет ключа редкого издания', () => {
    const d = fresh();
    delete d.en['rare.kids_4'];
    delete d.ru['rare.kids_4'];
    expect(errs(d).some((e) => e.includes('rare.kids_4'))).toBe(true);
  });
  it('код ссылается на несуществующий ключ', () => {
    const d = fresh();
    d.codeSources.push("const x = t('no.such.key');");
    expect(errs(d).some((e) => e.includes('no.such.key'))).toBe(true);
  });
  it('title_key из style.json обязателен', () => {
    const d = fresh();
    delete d.en['my_shelf'];
    delete d.ru['my_shelf'];
    expect(errs(d).some((e) => e.includes('my_shelf'))).toBe(true);
  });
  // звук
  it('нет файла звука; лишний файл; перебор размера', () => {
    const d = fresh();
    d.audioFiles.delete('sfx/star_2.ogg');
    d.audioFiles.set('sfx/extra.ogg', 10);
    d.audioFiles.set('sfx/ui_click.mp3', 900_000);
    const e = errs(d);
    expect(e.some((x) => x.includes('star_2.ogg'))).toBe(true);
    expect(e.some((x) => x.includes('extra.ogg'))).toBe(true);
    expect(e.some((x) => x.includes('ui_click.mp3') && x.includes('>'))).toBe(true);
  });
  it('нет строки в LICENSES.md', () => {
    const d = fresh();
    d.licenses = d.licenses.replace('`sfx/ui_click`', '`sfx/other`');
    expect(errs(d).some((e) => e.includes('sfx/ui_click') && e.includes('LICENSES'))).toBe(true);
  });
  // Ф2з: переезд, стенд света, ландшафт, свечение
  it('tray.slide и release.shots: плохие значения', () => {
    const bad = (mut: (d: D) => void, part: string) => {
      const d = fresh();
      mut(d);
      expect(errs(d).some((e) => e.includes(part)), part).toBe(true);
    };
    bad((d) => (d.config.tray.slide.trigger = 'now'), 'tray.slide.trigger');
    bad((d) => (d.config.tray.slide.delay_ms = -1), 'tray.slide.delay_ms');
    bad((d) => delete d.config.tray.slide, 'tray.slide');
    bad((d) => (d.config.release.shots.burn_level = 0), 'burn_level');
    bad((d) => (d.config.release.shots.burn_level = 300), 'burn_level');
    bad((d) => (d.config.release.shots.burn_max = 2), 'burn_max');
    bad((d) => (d.config.release.shots.contrast_min = 0.5), 'contrast_min');
    bad((d) => delete d.config.release.shots, 'release.shots');
  });
  // Ф3в: config.json v9
  it('quality.* и release.shots.diff_level: плохие значения', () => {
    const bad = (mut: (d: D) => void, part: string) => {
      const d = fresh();
      mut(d);
      expect(errs(d).some((e) => e.includes(part)), part).toBe(true);
    };
    expect(errs(fresh())).toEqual([]);
    bad((d) => delete d.config.quality, 'нет ключа quality');
    bad((d) => (d.config.quality.fps_threshold = 0), 'quality.fps_threshold');
    bad((d) => (d.config.quality.warmup_ms = -1), 'quality.warmup_ms');
    bad((d) => (d.config.quality.window_ms = '3000'), 'quality.window_ms');
    bad((d) => delete d.config.quality.window_ms, 'quality.window_ms');
    bad((d) => (d.config.quality.bad_windows = 0), 'quality.bad_windows');
    bad((d) => (d.config.quality.bad_windows = 1.5), 'quality.bad_windows');
    bad((d) => (d.config.release.shots.diff_level = 0), 'diff_level');
    bad((d) => (d.config.release.shots.diff_level = 256), 'diff_level');
    bad((d) => (d.config.release.shots.diff_level = 7.5), 'diff_level');
    bad((d) => delete d.config.release.shots.diff_level, 'diff_level');
  });
  it('style: ландшафт, переезд, eye_x, свечение финала', () => {
    const bad = (mut: (d: D) => void, part: string) => {
      const d = fresh();
      mut(d);
      expect(errs(d).some((e) => e.includes(part)), part).toBe(true);
    };
    const L = (d: D) => d.style.geometry.layouts.landscape;
    bad((d) => (L(d).slide.forward_ms = 0), 'slide.forward_ms');
    bad((d) => (L(d).slide.reverse_ms = -5), 'slide.reverse_ms');
    bad((d) => delete L(d).game_v12_work, 'game_v12_work');
    bad((d) => delete L(d).extra_w_v12_work, 'extra_w_v12_work');
    bad((d) => (L(d).game_v12.eye_x.rule = 'x'), 'game_v12.eye_x');
    bad((d) => delete L(d).game_v12_work.eye_x, 'game_v12_work.eye_x');
    bad((d) => (L(d).slide.progress.tray_x_span = 0.5), 'progress');
    bad((d) => (d.style.motion.finale.glow_by_stars = [0, 0.7, 0.4, 1]), 'glow_by_stars');
    bad((d) => (d.style.motion.finale.glow_by_stars = [0, 0.4, 1.5, 1]), 'glow_by_stars');
    bad((d) => (d.style.motion.finale.glow_by_stars = [0, 0.4]), 'glow_by_stars');
    bad((d) => delete d.style.motion.finale.warm_gain, 'warm_gain');
  });
  // вспомогательное
  it('разбор t() и диапазонов лицензий', () => {
    expect([...codeKeyRefs("t('a.b') + t(\"c\") + set('x') + mt('no')")]).toEqual(['a.b', 'c']);
    expect([...licensedNames('`sfx/book_knock_1..3`, `music/m`')]).toEqual(['sfx/book_knock_1', 'sfx/book_knock_2', 'sfx/book_knock_3', 'music/m']);
  });
});
