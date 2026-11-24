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
