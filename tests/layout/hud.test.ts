import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData, type Rect } from '../../src/layout/layout';
import { gameRects, hitRectCss, resultRects, separate, splitRewardLabel } from '../../src/layout/hud';
import en from '../../locales/en.json';
import ru from '../../locales/ru.json';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const MIN = styleJson.render3d.ui.min_hit_css_px;
const WINDOWS: [number, number][] = [
  [360, 640], [412, 915], [360, 900], [640, 640], [568, 320],
  [640, 360], [915, 412], [1280, 720], [1920, 1080], [2560, 1080],
];
const ov = (a: Rect, b: Rect): boolean => a[0] < b[0] + b[2] - 1e-6 && b[0] < a[0] + a[2] - 1e-6 && a[1] < b[1] + b[3] - 1e-6 && b[1] < a[1] + a[3] - 1e-6;

type G = ReturnType<typeof gameRects>;
const gameList = (g: G, solo: boolean): Rect[] => (solo ? [g.pause, g.sound, ...g.chips, g.primarySolo] : [g.pause, g.sound, ...g.chips, g.adHint, g.adReshake, g.primary]);

function zones(w: number, h: number, goals: number, result: boolean, solo = false): Rect[] {
  const l = computeGameLayout(data, w, h);
  if (result) {
    const r = resultRects(data, l, goals);
    return [r.next, r.again].map((x) => hitRectCss(x, l.k, MIN));
  }
  const g = gameRects(data, l, goals);
  return separate(gameList(g, solo).map((x) => hitRectCss(x, l.k, MIN)));
}

describe('зоны кнопок и чипов на списке окон', () => {
  for (const [w, h] of WINDOWS) {
    for (const goals of [1, 2]) for (const solo of [false, true]) {
      it(`игра ${w}×${h}, целей ${goals}, ${solo ? 'без наград' : 'три кнопки'}: ≥ 44×44 css, внутри окна, не перекрываются`, () => {
        const z = zones(w, h, goals, false, solo);
        const l = computeGameLayout(data, w, h);
        const g = gameRects(data, l, goals);
        // сначала — до разведения: у нарисованного не меньше 44 css; после — только если нет соседа вплотную
        const raw = gameList(g, solo).map((x) => hitRectCss(x, l.k, MIN));
        for (const r of raw) {
          expect(r[2]).toBeGreaterThanOrEqual(MIN - 1e-6);
          expect(r[3]).toBeGreaterThanOrEqual(MIN - 1e-6);
        }
        for (const r of z) {
          expect(r[0]).toBeGreaterThanOrEqual(-1e-6);
          expect(r[1]).toBeGreaterThanOrEqual(-1e-6);
          expect(r[0] + r[2]).toBeLessThanOrEqual(w + 1e-6);
          expect(r[1] + r[3]).toBeLessThanOrEqual(h + 1e-6);
        }
        for (let i = 0; i < z.length; i++) for (let j = i + 1; j < z.length; j++) expect(ov(z[i]!, z[j]!), `${i}/${j}`).toBe(false);
      });
    }
    it(`результат ${w}×${h}: кнопки ≥ 44×44, внутри окна, не перекрываются`, () => {
      const z = zones(w, h, 2, true);
      for (const r of z) {
        expect(r[2]).toBeGreaterThanOrEqual(MIN - 1e-6);
        expect(r[3]).toBeGreaterThanOrEqual(MIN - 1e-6);
        expect(r[0]).toBeGreaterThanOrEqual(-1e-6);
        expect(r[0] + r[2]).toBeLessThanOrEqual(w + 1e-6);
      }
      expect(ov(z[0]!, z[1]!)).toBe(false);
    });
  }
});

describe('три кнопки в ряд на экране игры (R-17)', () => {
  const insets = { top: 10, right: 44, bottom: 21, left: 44 };
  const cases: [number, number, typeof insets | undefined][] = [...WINDOWS.map(([w, h]) => [w, h, undefined] as [number, number, undefined]), [568, 320, insets], [360, 640, { top: 47, right: 0, bottom: 34, left: 0 }]];
  for (const [w, h, ins] of cases) {
    it(`${w}×${h}${ins ? ' с вырезом' : ''}: слоты внутри зоны buttons, один ряд, порядок подсказка — встряска — главная, зазор 8, зоны ≥ 44×44 и не пересекаются`, () => {
      const l = computeGameLayout(data, w, h, ins);
      const g = gameRects(data, l, 2);
      const bt = l.zones.buttons;
      const slots = [g.adHint, g.adReshake, g.primary];
      for (const r of [...slots, g.primarySolo]) {
        expect(r[0]).toBeGreaterThanOrEqual(bt[0] - 1e-6);
        expect(r[0] + r[2]).toBeLessThanOrEqual(bt[0] + bt[2] + 1e-6);
        expect(r[1]).toBeCloseTo(bt[1], 6);
      }
      for (let i = 0; i < slots.length - 1; i++) expect(slots[i + 1]![0] - (slots[i]![0] + slots[i]![2])).toBeCloseTo(8 * l.zoneScale, 6);
      const zs = separate([g.pause, g.sound, ...g.chips, ...slots].map((x) => hitRectCss(x, l.k, MIN)));
      for (const r of zs.slice(-3)) {
        expect(r[2]).toBeGreaterThanOrEqual(MIN - 1e-6);
        expect(r[3]).toBeGreaterThanOrEqual(MIN - 1e-6);
      }
      for (let i = 0; i < zs.length; i++) for (let j = i + 1; j < zs.length; j++) expect(ov(zs[i]!, zs[j]!), `${i}/${j}`).toBe(false);
    });
  }

  it('primary_solo стоит по центру зоны buttons', () => {
    const l = computeGameLayout(data, 360, 640);
    const g = gameRects(data, l, 1);
    const bt = l.zones.buttons;
    expect(g.primarySolo[0] + g.primarySolo[2] / 2).toBeCloseTo(bt[0] + bt[2] / 2, 6);
  });

  it('подпись награды: строка локали режется по «: » и совпадает с label.text обоих языков', () => {
    const text = styleJson.geometry.layouts.buttons.label.text as Record<string, Record<string, string[]>>;
    for (const [lang, table] of [['en', en], ['ru', ru]] as const) {
      for (const key of ['ad_hint', 'ad_reshake']) {
        expect(splitRewardLabel((table as Record<string, string>)[`ui.${key}`]!)).toEqual(text[lang]![key]);
      }
    }
  });
});

describe('слоты кнопок из положения раскладки', () => {
  const LAND: [number, number][] = WINDOWS.filter(([w, h]) => w > h);
  const exp = (slot: Rect, l: ReturnType<typeof computeGameLayout>): Rect => [l.zones.buttons[0] + slot[0] * l.zoneScale, l.zones.buttons[1] + slot[1] * l.zoneScale, slot[2] * l.zoneScale, slot[3] * l.zoneScale];
  const check = (w: number, h: number, pos: 'shake' | 'work', key: 'game_v12' | 'game_v12_work', ori: 'portrait' | 'landscape'): void => {
    const l = computeGameLayout(data, w, h, undefined, pos);
    const s = (styleJson.geometry.layouts[ori] as unknown as Record<string, { slots: Record<string, Rect> }>)[key]!.slots;
    const g = gameRects(data, l, 1);
    expect(g.adHint).toEqual(exp(s.ad_hint!, l));
    expect(g.adReshake).toEqual(exp(s.ad_reshake!, l));
    expect(g.primary).toEqual(exp(s.primary!, l));
    expect(g.primarySolo).toEqual(exp(s.primary_solo!, l));
  };
  for (const [w, h] of WINDOWS) {
    if (w > h) continue;
    it(`портрет ${w}×${h}: game_v12`, () => check(w, h, 'work', 'game_v12', 'portrait'));
  }
  for (const [w, h] of LAND) {
    it(`ландшафт ${w}×${h}, встряска: game_v12`, () => check(w, h, 'shake', 'game_v12', 'landscape'));
    it(`ландшафт ${w}×${h}, работа: game_v12_work`, () => check(w, h, 'work', 'game_v12_work', 'landscape'));
  }
});
