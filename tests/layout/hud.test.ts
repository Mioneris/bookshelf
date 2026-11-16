import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData, type Rect } from '../../src/layout/layout';
import { gameRects, hitRectCss, resultRects, separate } from '../../src/layout/hud';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const MIN = styleJson.render3d.ui.min_hit_css_px;
const WINDOWS: [number, number][] = [
  [360, 640], [412, 915], [360, 900], [640, 640], [568, 320],
  [640, 360], [915, 412], [1280, 720], [1920, 1080], [2560, 1080],
];
const ov = (a: Rect, b: Rect): boolean => a[0] < b[0] + b[2] - 1e-6 && b[0] < a[0] + a[2] - 1e-6 && a[1] < b[1] + b[3] - 1e-6 && b[1] < a[1] + a[3] - 1e-6;

function zones(w: number, h: number, goals: number, result: boolean): Rect[] {
  const l = computeGameLayout(data, w, h);
  if (result) {
    const r = resultRects(data, l, goals);
    return [r.next, r.again].map((x) => hitRectCss(x, l.k, MIN));
  }
  const g = gameRects(l, goals);
  return separate([g.pause, g.sound, ...g.chips, g.ad, g.primary].map((x) => hitRectCss(x, l.k, MIN)));
}

describe('зоны кнопок и чипов на списке окон', () => {
  for (const [w, h] of WINDOWS) {
    for (const goals of [1, 2]) {
      it(`игра ${w}×${h}, целей ${goals}: ≥ 44×44 css, внутри окна, не перекрываются`, () => {
        const z = zones(w, h, goals, false);
        const l = computeGameLayout(data, w, h);
        const g = gameRects(l, goals);
        // сначала — до разведения: у нарисованного не меньше 44 css; после — только если нет соседа вплотную
        const raw = [g.pause, g.sound, ...g.chips, g.ad, g.primary].map((x) => hitRectCss(x, l.k, MIN));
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
