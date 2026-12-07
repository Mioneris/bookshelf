import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData, type Rect } from '../../src/layout/layout';
import { hitRectCss, separate } from '../../src/layout/hud';
import { allDoneView, collectionView, confirmView, loadingView, menuView, pauseView, resultExtrasView, zoomView, type ShelfFamily } from '../../src/layout/screens';
import type { View } from '../../src/layout/view';
import { uiNumbers } from '../../src/app/uiNumbers';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const MIN = styleJson.render3d.ui.min_hit_css_px;
const n = uiNumbers;
const WINDOWS: [number, number][] = [
  [360, 640], [412, 915], [360, 900], [640, 640], [568, 320], [640, 360], [915, 412], [1280, 720], [1920, 1080], [2560, 1080],
];
const ov = (a: Rect, b: Rect): boolean => a[0] < b[0] + b[2] - 1e-6 && b[0] < a[0] + a[2] - 1e-6 && a[1] < b[1] + b[3] - 1e-6 && b[1] < a[1] + a[3] - 1e-6;

const fam = (f: string, owned: number[]): ShelfFamily => ({
  family: f,
  back: '#6B452A',
  name: f,
  editions: [1, 2, 3, 4].map((i) => ({ id: `${f}_${i}`, owned: owned.includes(i) })),
  trinket: 'item_cactus',
  trinketW: 26,
});
const families = [fam('wood', [1, 2]), fam('study', []), fam('kids', [4])];

const views = (l: ReturnType<typeof computeGameLayout>): [string, View][] => {
  const stars = Array.from({ length: 15 }, (_, i) => (i < 5 ? 3 : 0));
  const open = Array.from({ length: 15 }, (_, i) => i < 6);
  const names = { en: 'English', ru: 'Русский' };
  const menu = { stars, open, current: 6, muted: false, lang: 'en', langOpen: false, labels: { play: 'Play', language: 'Language', langNames: names } };
  const extras = { chance: 0.3, phase: 'offer' as const, edition: null, adAvailable: true, labels: { chance: 'c', open: 'o', ad: 'a', toMenu: 'm', miss: 'x', fresh: 'f' } };
  return [
    ['меню', menuView(data, l, menu, n)],
    ['меню, список языков', menuView(data, l, { ...menu, langOpen: true }, n)],
    ['пауза', pauseView(data, l, { muted: false, labels: { resume: 'r', restart: 's', menu: 'm' } }, n)],
    ['окно согласия', confirmView(data, l, { title: 't', body: 'b', yes: 'y', back: 'n' }, n)],
    ['все уровни пройдены', allDoneView(data, l, { title: 't', body: 'b', button: 'm' }, n)],
    ['моя полка', collectionView(data, l, { families, title: 'My Shelf', playLabel: 'Play', zoom: null }, n)],
    ['результат: предложение', resultExtrasView(data, l, extras, n)],
    ['результат: издание', resultExtrasView(data, l, { ...extras, phase: 'revealed', edition: { id: 'wood_1', name: 'x' } }, n)],
  ];
};

describe('виды экранов на списке окон: зоны нажатия', () => {
  for (const [w, h] of WINDOWS) {
    it(`${w}×${h}: ≥ 44×44 css, внутри окна, не перекрываются`, () => {
      const l = computeGameLayout(data, w, h);
      for (const [name, v] of views(l)) {
        const real = v.hits.filter((x) => x.rect[2] > 0);
        const css = real.map((x) => hitRectCss(x.rect, l.k, MIN));
        for (const [i, r] of css.entries()) {
          // зона растёт до 44 css; редкие издания на «Моей полке» — предмет на ярусе: исключение (spec «Управление»)
          if (!real[i]!.id.startsWith('edition:')) {
            expect(r[2], `${name} ${real[i]!.id} ширина`).toBeGreaterThanOrEqual(MIN - 1e-6);
            expect(r[3], `${name} ${real[i]!.id} высота`).toBeGreaterThanOrEqual(MIN - 1e-6);
          }
          expect(r[0], `${name} ${real[i]!.id} слева`).toBeGreaterThanOrEqual(-1e-6);
          expect(r[1], `${name} ${real[i]!.id} сверху`).toBeGreaterThanOrEqual(-1e-6);
          expect(r[0] + r[2], `${name} ${real[i]!.id} справа`).toBeLessThanOrEqual(w + 1e-6);
          expect(r[1] + r[3], `${name} ${real[i]!.id} снизу`).toBeLessThanOrEqual(h + 1e-6);
        }
        // после разведения соседей зоны не перекрываются
        const sep = separate(css);
        for (let a = 0; a < sep.length; a++) for (let b = a + 1; b < sep.length; b++) expect(ov(sep[a]!, sep[b]!), `${name}: ${real[a]!.id} × ${real[b]!.id}`).toBe(false);
      }
    });
  }
});

describe('виды экранов: содержание', () => {
  const l = computeGameLayout(data, 360, 640);
  const lL = computeGameLayout(data, 712, 360);
  it('меню: 15 плиток, у открытых зона, у закрытых замок; у текущего ободок', () => {
    const [, v] = views(l)[0]!;
    expect(v.hits.filter((h) => h.id.startsWith('level:'))).toHaveLength(6);
    expect(v.models.filter((m) => m.model === 'icon_lock')).toHaveLength(9);
    expect(v.models.filter((m) => m.model === 'ui_tile_rim')).toHaveLength(1);
    expect(v.hits.map((h) => h.id)).toEqual(expect.arrayContaining(['play', 'collection', 'sound', 'lang']));
    // закрытые плитки слиты (неподвижное), открытые — отдельно
    expect(v.models.filter((m) => m.model === 'ui_tile_level' && m.merge)).toHaveLength(9);
    expect(v.models.filter((m) => m.model === 'ui_tile_level' && !m.merge)).toHaveLength(6);
  });
  it('меню: 4 в ряд в портрете, 5 в ландшафте', () => {
    const rowsOf = (lay: typeof l): number => new Set(views(lay)[0]![1].models.filter((m) => m.model === 'ui_tile_level').map((m) => Math.round(m.cy))).size;
    expect(rowsOf(l)).toBe(4);
    expect(rowsOf(lL)).toBe(3);
  });
  it('«Моя полка»: 12 мест, полученные — модели изданий, остальные — силуэты', () => {
    const [, v] = views(l)[5]!;
    expect(v.models.filter((m) => m.model.startsWith('rare_wood_') || m.model.startsWith('rare_kids_'))).toHaveLength(3);
    expect(v.models.filter((m) => m.model === 'rare_silhouette')).toHaveLength(9);
    expect(v.hits.filter((h) => h.id.startsWith('edition:'))).toHaveLength(3);
    expect(v.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['3 / 12', 'My Shelf', 'wood · 2/4', 'study · 0/4', 'kids · 1/4']));
  });
  it('«Моя полка»: ландшафт — три секции в ряд, плашки ниже полки', () => {
    const [, v] = views(lL)[5]!;
    const xs = new Set(v.models.filter((m) => m.model === 'shelf_back').map((m) => Math.round(m.cx)));
    expect(xs.size).toBe(3);
    expect(new Set(v.models.filter((m) => m.model === 'shelf_back').map((m) => Math.round(m.cy))).size).toBe(1);
  });
  it('издание крупно: затемнение zoom, закрытие нажатием мимо', () => {
    const z = zoomView(data, l, 'wood_1', 'Name', n);
    expect(z.dim?.alpha).toBe(n.overlay.dim_alpha.zoom);
    expect(z.hits.map((h) => h.id)).toEqual(['zoom_close']);
    expect(z.models[0]!.model).toBe('rare_wood_1');
  });
  it('загрузка: полоса без текста, заполнение по доле', () => {
    const v0 = loadingView(data, l, 0, n);
    const v5 = loadingView(data, l, 0.5, n);
    expect(v0.texts).toHaveLength(0);
    expect(v0.models).toHaveLength(1);
    expect(v5.models.find((m) => m.model === 'ui_bar_fill')!.sx).toBe(0.5);
  });
  it('пауза: четыре действия; окно согласия: подтвердить и «Назад»; все пройдены: одна кнопка', () => {
    expect(views(l)[2]![1].hits.map((h) => h.id)).toEqual(['resume', 'restart', 'menu', 'sound']);
    expect(views(l)[3]![1].hits.map((h) => h.id)).toEqual(['confirm', 'back']);
    expect(views(l)[4]![1].hits.map((h) => h.id)).toEqual(['to_menu']);
    expect(views(l)[2]![1].dim?.alpha).toBe(n.overlay.dim_alpha.pause);
    expect(views(l)[3]![1].dim?.alpha).toBe(n.overlay.dim_alpha.consent);
    expect(views(l)[4]![1].dim).toBeUndefined();
  });
  it('результат: «Открыть» и реклама, пока предложение; после розыгрыша — только «В меню»', () => {
    expect(views(l)[6]![1].hits.map((h) => h.id)).toEqual(['to_menu', 'rare_open', 'rare_ad']);
    expect(views(l)[7]![1].hits.map((h) => h.id)).toEqual(['to_menu']);
  });
});

describe('R-47 (v25): пауза и окна согласия — перед ящиком и книгой в руке', () => {
  const D = styleJson.render3d.depth_u;
  const L = computeGameLayout(data, 712, 360);
  const pause = pauseView(data, L, { muted: false, labels: { resume: 'r', restart: 's', menu: 'm' } }, n);
  const consent = confirmView(data, L, { title: 't', body: 'b', yes: 'y', back: 'n' }, n);
  for (const [name, v] of [['пауза', pause], ['окно согласия', consent]] as const) {
    it(`${name}: затемнение и панель глубже перёда ящика и книги в руке, ниже «Крупно»`, () => {
      expect(v.dim!.depth).toBeGreaterThan(D.tray_front);
      expect(v.dim!.depth).toBeGreaterThan(D.hand_front_v23);
      for (const m of v.models) {
        expect(m.depth, `${name} ${m.model}`).toBeGreaterThan(v.dim!.depth);
      }
      expect(Math.max(...v.models.map((m) => m.depth))).toBeLessThan(n.overlay.zoom_depth_u + 20);
    });
  }
  it('«Моя полка» («Крупно») и результат читают прежнюю глубину затемнения', () => {
    const zv = zoomView(data, L, 'wood_1', 'x', n);
    expect(zv.dim!.depth).toBe(n.overlay.dim_depth_u);
  });
});
