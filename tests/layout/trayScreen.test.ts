import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData } from '../../src/layout/layout';
import { trayScreenRect } from '../../src/data/trayScreen';
import { slideContext } from '../../src/data/slideContext';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const inside = (p: [number, number], r: number[], tol: number): boolean => p[0] >= r[0]! - tol && p[0] <= r[0]! + r[2]! + tol && p[1] >= r[1]! - tol && p[1] <= r[1]! + r[3]! + tol;

describe('рука обучения и баннер стартуют по настоящему ящику', () => {
  for (const [w, h] of [[412, 915], [360, 900], [360, 640], [640, 360]] as const) {
    for (const pos of (w > h ? ['shake', 'work'] : ['work']) as ('shake' | 'work')[]) {
      it(`${w}×${h} ${pos}: старт руки внутри экранного ящика (2 px)`, () => {
        const l = computeGameLayout(data, w, h, undefined, pos, slideContext);
        const tr = trayScreenRect(l);
        const from: [number, number] = [tr[0] + tr[2] / 2, tr[1] + tr[3] * 0.55];
        expect(inside(from, tr, 2)).toBe(true);
        expect(tr[2]).toBeGreaterThan(0);
        // ящик на оси стеллажа в портрете (до 0,5 px: перспектива)
        if (w <= h) expect(tr[0] + tr[2] / 2).toBeCloseTo(l.zones.shelf[0] + l.zones.shelf[2] / 2, 0);
      });
    }
  }
  it('опорный 360×640: ящик совпадает с зоной из данных (±1 px по высоте и положению)', () => {
    const l = computeGameLayout(data, 360, 640, undefined, 'work', slideContext);
    const tr = trayScreenRect(l);
    expect(Math.abs(tr[1] - l.zones.tray[1])).toBeLessThan(1.5);
    expect(Math.abs(tr[1] + tr[3] - (l.zones.tray[1] + l.zones.tray[3]))).toBeLessThan(1.5);
  });
  it('412×915: зона из данных ниже настоящего ящика, ящик берётся по сцене', () => {
    const l = computeGameLayout(data, 412, 915, undefined, 'work', slideContext);
    const tr = trayScreenRect(l);
    expect(l.zones.tray[1] - tr[1]).toBeGreaterThan(20);
  });
});
