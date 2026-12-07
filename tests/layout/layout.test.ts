import { describe, expect, it } from 'vitest';
import { blendLayouts, computeGameLayout, minMargin, pickOrientation, type GameLayout, type Rect } from '../../src/layout/layout';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as Parameters<typeof computeGameLayout>[0];
const EPS = 1e-6;

const WINDOWS: [number, number][] = [
  [360, 640], [412, 915], [360, 900], [640, 640], [568, 320],
  [640, 360], [915, 412], [1280, 720], [1920, 1080], [2560, 1080], [712, 360], [1638, 792], [819, 440], [840, 540],
];

const inside = (r: Rect, s: Rect): boolean => r[0] >= s[0] - EPS && r[1] >= s[1] - EPS && r[0] + r[2] <= s[0] + s[2] + EPS && r[1] + r[3] <= s[1] + s[3] + EPS;
const overlap = (a: Rect, b: Rect): boolean => a[0] < b[0] + b[2] - EPS && b[0] < a[0] + a[2] - EPS && a[1] < b[1] + b[3] - EPS && b[1] < a[1] + a[3] - EPS;

function check(l: GameLayout, w: number, h: number): void {
  const win: Rect = [0, 0, w / l.k, h / l.k];
  expect(l.window[0]).toBeCloseTo(win[2], 6);
  expect(l.window[1]).toBeCloseTo(win[3], 6);
  expect(inside(l.safe, win)).toBe(true);
  for (const [name, r] of Object.entries(l.zones)) {
    expect(inside(r as Rect, l.safe), `${name} внутри безопасной зоны ${w}×${h}`).toBe(true);
    expect(inside(r as Rect, win), `${name} внутри окна ${w}×${h}`).toBe(true);
  }
  expect(overlap(l.zones.shelf, l.zones.tray), `shelf/tray ${w}×${h}`).toBe(false);
  expect(l.extra[0]).toBeGreaterThanOrEqual(0);
  expect(l.extra[1]).toBeGreaterThanOrEqual(0);
  expect(l.zoneScale).toBeLessThanOrEqual(1);
  // R-47 (v25): в «работе» ландшафта шнур по верху ящика (lamp_cord_rule_v25), может быть короче cord_min_px (ножка лампы выше верха окна)
  const rule = l.orientation === 'landscape' && l.position === 'work' ? (data.layouts.landscape as unknown as { game_v12_work: { lamp_cord_rule_v25?: { above_tray_px: number; drop_px: number; min_px: number } } }).game_v12_work.lamp_cord_rule_v25 : undefined;
  expect(l.lamp.cord).toBeGreaterThanOrEqual(rule ? rule.min_px : data.layouts.lamp.cord_min_px);
  expect(l.lamp.cord).toBeLessThanOrEqual(data.layouts.lamp.cord_max_px);
  if (rule) expect(l.lamp.cord, `низ плафона выше верха ящика ${w}×${h}`).toBeCloseTo(Math.min(data.layouts.lamp.cord_max_px, Math.max(rule.min_px, l.zones.tray[1] - rule.above_tray_px - rule.drop_px - l.lamp.pivotY)), 6);
}

describe('раскладка game', () => {
  for (const side of [0, 44]) {
    for (const [w, h] of WINDOWS) {
      it(`окно ${w}×${h}, боковые отступы ${side}`, () => {
        const l = computeGameLayout(data, w, h, { top: 0, right: side, bottom: 0, left: side });
        check(l, w, h);
        expect(l.orientation).toBe(w > h ? 'landscape' : 'portrait');
      });
    }
  }
  it('с отступами сверху и снизу тоже внутри', () => {
    for (const [w, h] of WINDOWS) {
      const l = computeGameLayout(data, w, h, { top: 47, right: 0, bottom: 34, left: 0 });
      check(l, w, h);
    }
  });
  it('квадрат — портрет', () => {
    expect(pickOrientation(640, 640)).toBe('portrait');
    expect(computeGameLayout(data, 640, 640).orientation).toBe('portrait');
  });
  it('опорные экраны: k = 1, запаса нет, поле ≥ safe.min_margin_px', () => {
    const p = computeGameLayout(data, 360, 640);
    expect(p.k).toBe(1);
    expect(p.extra).toEqual([0, 0]);
    // Ф2ж, R-18 п. 1: портрет читает game_v12 (мир 0,84, ящик перед кромкой)
    expect(p.zones.shelf).toEqual([40.5, 84, 278, 236.9]);
    expect(p.zones.tray).toEqual([10.1, 324.7, 338.8, 243.5]);
    expect(p.worldScale).toBeCloseTo(0.84, 9);
    expect(p.eyeAbovePx).toBeCloseTo(25.2, 9);
    expect(p.trayV12).toBe(true);
    const l = computeGameLayout(data, 712, 360);
    expect(l.k).toBe(1);
    // Ф2з: ландшафт по умолчанию — «работа» (game_v12_work): мир 0,84, ящик справа между панелью и кнопками
    expect(l.zones.tray).toEqual([362.6, 89.8, 338.8, 206]);
    expect(minMargin(l)).toBeGreaterThanOrEqual(data.layouts.safe.min_margin_px);
    // R-47 (v25): шнур «работы» по верху ящика: 89,8 − 10 − 96 − 0
    expect(l.lamp.cord).toBeCloseTo(-16.2, 6);
    expect(l.trayV12).toBe(true);
    expect(l.worldScale).toBeCloseTo(0.84, 9);
    expect(l.position).toBe('work');
    expect(l.eyeX).toBeCloseTo(356, 9);
  });
  it('ультраширокое окно: промежуток стеллаж—ящик не растёт (опорный 50,6 уже больше gap_max), растут поля', () => {
    const ref = computeGameLayout(data, 712, 360);
    const refGap = ref.zones.tray[0] - (ref.zones.shelf[0] + ref.zones.shelf[2]);
    const l = computeGameLayout(data, 2560, 1080);
    const gap = l.zones.tray[0] - (l.zones.shelf[0] + l.zones.shelf[2]);
    expect(refGap).toBeCloseTo(50.6, 1);
    expect(gap).toBeCloseTo(refGap, 6);
    expect(l.safe[0]).toBeGreaterThanOrEqual(0);
    // «встряска»: промежуток между левым блоком и колонкой растёт до gap_max (120)
    const sh = computeGameLayout(data, 2560, 1080, { top: 0, right: 0, bottom: 0, left: 0 }, 'shake');
    const shGap = sh.zones.top_bar[0] - (sh.zones.tray[0] + sh.zones.tray[2]);
    expect(shGap).toBeLessThanOrEqual((data.layouts.landscape.extra_w_v12 as { gap_max: number }).gap_max + 1e-6);
  });
  it('переезд: t = 0 и 1 дают концы', () => {
    const a = computeGameLayout(data, 360, 640);
    const b = computeGameLayout(data, 712, 360);
    const a0 = blendLayouts(a, b, 0).zones.shelf;
    a.zones.shelf.forEach((v, i) => expect(a0[i]! * b.k).toBeCloseTo(v * a.k, 6));
    blendLayouts(a, b, 1).zones.tray.forEach((v, i) => expect(v).toBeCloseTo(b.zones.tray[i]!, 9));
    const mid = blendLayouts(a, b, 0.5).zones.shelf;
    expect(mid[0]).toBeCloseTo((a.zones.shelf[0] * (a.k / b.k) + b.zones.shelf[0]) / 2, 9);
  });
});
