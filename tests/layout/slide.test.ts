import { describe, expect, it } from 'vitest';
import styleJson from '../../assets/style.json';
import { slideContext } from '../../src/data/slideContext';
import { computeGameLayout, type GameLayout, type LayoutData, type Rect } from '../../src/layout/layout';
import { SlideMachine, slideLayout, slideProgress, smootherstep } from '../../src/layout/slide';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const land = styleJson.geometry.layouts.landscape as unknown as {
  slide: { forward_ms: number; reverse_ms: number; progress: { tray_y_until: number; tray_x_from: number; tray_x_span: number }; keyframes_ref_712x360: Record<string, unknown>[]; keyframes_lamp_v24: { t: number; lamp_pivot_x: number }[]; keyframes_lamp_cord_v25: { t: number; cord_px: number }[] };
  game_v12: { world: { tray_x_px: number } };
  game_v12_work: { world: { tray_x_px: number }; lamp_pivot_x_v24: number };
};
const P = land.slide.progress;
const shake = (w: number, h: number, i = { top: 0, right: 0, bottom: 0, left: 0 }): GameLayout => computeGameLayout(data, w, h, i, 'shake', slideContext);
const work = (w: number, h: number, i = { top: 0, right: 0, bottom: 0, left: 0 }): GameLayout => computeGameLayout(data, w, h, i, 'work', slideContext);
const mid = (t: number, w: number, h: number, i?: { top: number; right: number; bottom: number; left: number }): GameLayout => slideLayout(shake(w, h, i), work(w, h, i), t, P, slideContext);

const WINDOWS: [number, number][] = [[568, 320], [640, 360], [712, 360], [915, 412], [1280, 720], [1920, 1080], [2560, 1080], [800, 600], [1024, 600], [667, 375]];
const INSETS = [
  { top: 0, right: 0, bottom: 0, left: 0 },
  { top: 0, right: 44, bottom: 0, left: 44 },
  { top: 47, right: 0, bottom: 34, left: 0 },
];
const near = (a: readonly number[], b: readonly number[], eps: number, what: string): void => a.forEach((x, i) => expect(Math.abs(x - b[i]!), `${what}[${i}] ${x} vs ${b[i]}`).toBeLessThanOrEqual(eps));

describe('кривая и прогрессы', () => {
  it('smootherstep: концы, середина, монотонность', () => {
    expect(smootherstep(0)).toBe(0);
    expect(smootherstep(1)).toBe(1);
    expect(smootherstep(0.5)).toBeCloseTo(0.5, 12);
    let prev = 0;
    for (let u = 0; u <= 1; u += 0.01) {
      expect(smootherstep(u)).toBeGreaterThanOrEqual(prev);
      prev = smootherstep(u);
    }
  });
  it('подъём кончается в 0,65, сдвиг начинается в 0,2, оба — в t = 1', () => {
    expect(slideProgress(0.65, P).trayY).toBe(1);
    expect(slideProgress(0.2, P).trayX).toBe(0);
    expect(slideProgress(0.1, P).trayX).toBe(0);
    expect(slideProgress(1, P)).toEqual({ world: 1, trayY: 1, trayX: 1 });
    expect(slideProgress(0, P)).toEqual({ world: 0, trayY: 0, trayX: 0 });
    expect(slideProgress(0.5, P).trayY).toBeCloseTo(smootherstep(0.5 / 0.65), 12);
    expect(slideProgress(0.6, P).trayX).toBeCloseTo(smootherstep(0.4 / 0.8), 12);
  });
  it('машина хода: вперёд 700 мс, назад 450 мс, повторное начало игнорируется', () => {
    const m = new SlideMachine(land.slide);
    expect(m.t).toBe(1);
    m.begin('forward');
    expect(m.moving).toBe(false); // уже в «работе»
    m.begin('reverse');
    m.begin('forward'); // игнор: уже идёт
    expect(m.dir).toBe('reverse');
    expect(m.advance(225)).toBe(false);
    expect(m.t).toBeCloseTo(0.5, 9);
    expect(m.advance(225)).toBe(true);
    expect(m.t).toBe(0);
    m.begin('forward');
    for (let i = 0; i < 6; i++) expect(m.advance(100)).toBe(false);
    expect(m.advance(100)).toBe(true);
    expect(m.t).toBe(1);
    m.begin('reverse');
    m.advance(100);
    m.jump(1);
    expect(m.moving).toBe(false);
  });
});

describe('положения ландшафта', () => {
  it('опорный 712×360: «встряска» и «работа» равны данным', () => {
    const a = shake(712, 360);
    const b = work(712, 360);
    const g = land as unknown as Record<string, Record<string, unknown>>;
    for (const [l, key] of [[a, 'game_v12'], [b, 'game_v12_work']] as const) {
      const d = g[key]!;
      expect(l.worldScale).toBeCloseTo(d.world_scale as number, 9);
      for (const z of ['shelf', 'tray', 'top_bar', 'buttons'] as const) near(l.zones[z], d[z] as number[], 0.06, `${key}.${z}`);
      expect(l.trayV12).toBe(true);
    }
    // глаз: над серединой левого блока на «встряске», середина окна в «работе»
    expect(a.eyeX).toBeCloseTo(160, 0);
    expect(b.eyeX).toBeCloseTo(356, 9);
    expect(a.eyeAbovePx).toBeCloseTo(17.7, 9);
    expect(b.eyeAbovePx).toBeCloseTo(25.2, 9);
    expect(a.lamp.pivotX).toBeCloseTo(307, 9);
    // R-46 (v24): лампа «работы» посередине просвета стеллаж—ящик (было 173 — над стеллажом)
    expect(b.lamp.pivotX).toBeCloseTo(land.game_v12_work.lamp_pivot_x_v24, 9);
    expect(a.lamp.cord).toBe(55);
    // R-47 (v25): шнур «работы» — по верху ящика (lamp_cord_rule_v25)
    const rule = (land.game_v12_work as unknown as { lamp_cord_rule_v25: { above_tray_px: number; drop_px: number; min_px: number } }).lamp_cord_rule_v25;
    expect(b.lamp.cord).toBeCloseTo(b.zones.tray[1] - rule.above_tray_px - rule.drop_px - b.lamp.pivotY, 6);
    // ось ящика: в «встряске» на оси стеллажа, в «работе» — из данных (±1 px мира)
    expect(a.trayWorld!.x).toBe(0);
    expect(Math.abs(b.trayWorld!.x - land.game_v12_work.world.tray_x_px)).toBeLessThan(1);
  });
  for (const ins of INSETS) {
    for (const [w, h] of WINDOWS) {
      for (const pos of ['shake', 'work'] as const) {
        it(`${pos}: ${w}×${h}, отступы ${JSON.stringify(ins)} — в окне и безопасной зоне, ящик не задевает панель и кнопки`, () => {
          const l = pos === 'shake' ? shake(w, h, ins) : work(w, h, ins);
          if (l.orientation !== 'landscape') return;
          checkLayout(l, w, h);
        });
      }
    }
  }
});

const inside = (r: Rect, s: Rect, eps = 1e-6): boolean => r[0] >= s[0] - eps && r[1] >= s[1] - eps && r[0] + r[2] <= s[0] + s[2] + eps && r[1] + r[3] <= s[1] + s[3] + eps;
const overlap = (a: Rect, b: Rect): boolean => a[0] < b[0] + b[2] - 1e-6 && b[0] < a[0] + a[2] - 1e-6 && a[1] < b[1] + b[3] - 1e-6 && b[1] < a[1] + a[3] - 1e-6;
function checkLayout(l: GameLayout, w: number, h: number): void {
  const win: Rect = [0, 0, w / l.k, h / l.k];
  for (const [name, r] of Object.entries(l.zones)) {
    expect(inside(r as Rect, l.safe, 0.05), `${name} в безопасной зоне ${w}×${h}`).toBe(true);
    expect(inside(r as Rect, win, 0.05), `${name} в окне`).toBe(true);
  }
  expect(overlap(l.zones.tray, l.zones.top_bar), 'tray/top_bar').toBe(false);
  expect(overlap(l.zones.tray, l.zones.buttons), 'tray/buttons').toBe(false);
  expect(overlap(l.zones.shelf, l.zones.top_bar), 'shelf/top_bar').toBe(false);
  expect(overlap(l.zones.shelf, l.zones.buttons), 'shelf/buttons').toBe(false);
  if (l.position === 'work') expect(overlap(l.zones.shelf, l.zones.tray), 'shelf/tray').toBe(false);
  // поле не меньше 10 px опорного экрана (поле в логических px / zoneScale); известное исключение — низ переда ящика
  // на «встряске»: 9,9 px (число R-20, не двигаем и не округляем)
  const [sx, sy, sw, sh] = l.safe;
  const field = (r: Rect, skipBottom: boolean): number => Math.min(r[0] - sx, r[1] - sy, sx + sw - (r[0] + r[2]), skipBottom ? Infinity : sy + sh - (r[1] + r[3])) / l.zoneScale;
  for (const [name, r] of Object.entries(l.zones)) {
    const exc = l.position === 'shake' && name === 'tray';
    expect(field(r as Rect, exc), `поле ${name}`).toBeGreaterThanOrEqual(10 - 0.06);
  }
  if (l.position === 'shake') expect((sy + sh - (l.zones.tray[1] + l.zones.tray[3])) / l.zoneScale, 'низ переда ящика').toBeGreaterThanOrEqual(9.9 - 0.06);
}

describe('концы пути и keyframes', () => {
  for (const ins of INSETS) {
    for (const [w, h] of WINDOWS) {
      it(`t = 0 и t = 1 совпадают с положениями: ${w}×${h}, ${JSON.stringify(ins)}`, () => {
        const a = shake(w, h, ins);
        const b = work(w, h, ins);
        expect(slideLayout(a, b, 0, P, slideContext)).toEqual(a);
        expect(slideLayout(a, b, 1, P, slideContext)).toEqual(b);
        // и сразу рядом с концами раскладка непрерывна (без скачка > 0,5 px)
        if (a.orientation !== 'landscape') return;
        near(mid(1e-4, w, h, ins).zones.shelf, a.zones.shelf, 0.5, 'shelf≈a');
        near(mid(1 - 1e-4, w, h, ins).zones.shelf, b.zones.shelf, 0.5, 'shelf≈b');
        near(mid(1e-4, w, h, ins).zones.tray, a.zones.tray, 0.5, 'tray≈a');
        near(mid(1 - 1e-4, w, h, ins).zones.tray, b.zones.tray, 0.5, 'tray≈b');
      });
    }
  }
  it('11 keyframes опорного 712×360 (допуск 1,5 px: shelf, top_bar, buttons, lamp_pivot_x, world_scale; tray — объемлющий прямоугольник)', () => {
    for (const kf of land.slide.keyframes_ref_712x360) {
      const t = kf.t as number;
      const l = mid(t, 712, 360);
      const where = `t=${t}`;
      expect(Math.abs(l.worldScale - (kf.world_scale as number)), where + ' world_scale').toBeLessThan(0.006);
      near(l.zones.shelf, kf.shelf as number[], 1.5, where + ' shelf');
      near(l.zones.top_bar, kf.top_bar as number[], 1.5, where + ' top_bar');
      near(l.zones.buttons, kf.buttons as number[], 1.5, where + ' buttons');
      // R-46 (v24): подвес лампы — из slide.keyframes_lamp_v24 (те же t)
      const kl = land.slide.keyframes_lamp_v24.find((x) => x.t === t)!;
      expect(Math.abs(l.lamp.pivotX - kl.lamp_pivot_x), where + ' lamp').toBeLessThan(1.5);
      // R-47 (v25): шнур лампы на переезде — из slide.keyframes_lamp_cord_v25 (те же t)
      const kc = land.slide.keyframes_lamp_cord_v25.find((x) => x.t === t)!;
      expect(Math.abs(l.lamp.cord - kc.cord_px), where + ' шнур').toBeLessThan(1.5);
      near(l.zones.tray, kf.tray as number[], 0.5, where + ' tray');
    }
  });
  it('R-47 (v25): на переезде низ плафона выше верха идущего ящика на above_tray_px, пока шнур не упёрся в min_px', () => {
    const rule = (land.game_v12_work as unknown as { lamp_cord_rule_v25: { above_tray_px: number; drop_px: number; min_px: number } }).lamp_cord_rule_v25;
    for (const [w, h] of [[712, 360], [819, 440], [915, 412], [1280, 720], [1920, 1080], [1638, 792], [840, 540]] as [number, number][]) {
      for (let i = 0; i <= 20; i++) {
        const l = mid(i / 20, w, h);
        if (l.orientation !== 'landscape') continue;
        const limit = Math.max(rule.min_px, l.zones.tray[1] - rule.above_tray_px - rule.drop_px - l.lamp.pivotY);
        expect(l.lamp.cord, `${w}×${h} t=${i / 20}`).toBeLessThanOrEqual(limit + 1e-6);
      }
    }
  });
  for (const ins of INSETS) {
    for (const [w, h] of WINDOWS) {
      it(`по пути ящик не задевает панель и кнопки, всё в окне: ${w}×${h}, ${JSON.stringify(ins)}`, () => {
        if (w <= h) return;
        for (let i = 1; i < 20; i++) {
          const l = mid(i / 20, w, h, ins);
          const win: Rect = [0, 0, w / l.k, h / l.k];
          for (const [name, r] of Object.entries(l.zones)) expect(inside(r as Rect, win, 0.6), `${name} t=${i / 20}`).toBe(true);
          expect(overlap(l.zones.tray, l.zones.top_bar), `tray/top_bar t=${i / 20}`).toBe(false);
          expect(overlap(l.zones.tray, l.zones.buttons), `tray/buttons t=${i / 20}`).toBe(false);
        }
      });
    }
  }
});

describe('R-46 (v24): лампа «работы» посередине просвета стеллаж—ящик', () => {
  for (const ins of INSETS) {
    for (const [w, h] of WINDOWS) {
      it(`${w}×${h}, ${JSON.stringify(ins)}`, () => {
        if (w <= h) return;
        const l = work(w, h, ins);
        const shelfR = l.zones.shelf[0] + l.zones.shelf[2];
        const trayL = l.zones.tray[0];
        // подвес — в середине просвета: по зонам 337,3, по видимым габаритам (стойка и стенка с перспективой) 338,9 — в данных 339;
        // плафон (55–57 px) шире просвета (50,6), поровну заходит на стойку стеллажа и стенку ящика, не на книги (замер — R-46 в репо «Стиля»)
        expect(l.lamp.pivotX).toBeGreaterThan(shelfR);
        expect(l.lamp.pivotX).toBeLessThan(trayL);
        expect(Math.abs(l.lamp.pivotX - (shelfR + trayL) / 2), `pivot ${l.lamp.pivotX} vs ${shelfR}…${trayL}`).toBeLessThan(2 * l.zoneScale);
        // по пути подвес не уходит левее, чем на «встряске», и не правее «работы» (лампа не пересекает стеллаж)
        const a = shake(w, h, ins).lamp.pivotX;
        for (let i = 0; i <= 20; i++) {
          const p = mid(i / 20, w, h, ins).lamp.pivotX;
          expect(p).toBeGreaterThanOrEqual(Math.min(a, l.lamp.pivotX) - 1e-6);
          expect(p).toBeLessThanOrEqual(Math.max(a, l.lamp.pivotX) + 1e-6);
        }
      });
    }
  }
});
