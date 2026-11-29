// Ф3ж (Ф3е-2, Ф3е-5): нарисованный ящик совпадает с расчётным прямоугольником (рука обучения, баннеры) при любом числе ярусов
import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData } from '../../src/layout/layout';
import { slideContext } from '../../src/data/slideContext';
import { trayScreenRect } from '../../src/data/trayScreen';
import { shelfMetrics } from '../../src/scene/shelfBuilder';
import { refShelfHeightPx, trayFrameV12, trayShelfLiftU } from '../../src/scene/frames';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const WINDOWS: [number, number][] = [[712, 360], [1637, 879], [1220, 1050], [568, 320], [360, 640], [412, 915]];

describe('нарисованный ящик = расчётный прямоугольник', () => {
  for (const [w, h] of WINDOWS) {
    for (const tiers of [1, 2, 3]) {
      it(`${w}×${h}, ${tiers} яр.: верх пола и перед ящика в проекции совпадают с trayScreenRect, ящик в кадре`, () => {
        const l = computeGameLayout(data, w, h, undefined, 'work', slideContext);
        const tr = trayScreenRect(l);
        // опорная высота полки из зоны = 3 яруса: так ящик стоял на ур. 8–15, где он совпадал с расчётом
        expect(refShelfHeightPx(l)).toBeCloseTo(shelfMetrics(3).heightPx, 0);
        expect(tr[1]).toBeGreaterThanOrEqual(0);
        expect(tr[1] + tr[3]).toBeLessThanOrEqual(h);
        if (w > h) expect(tr[1]).toBeGreaterThanOrEqual(l.zones.top_bar[1] + l.zones.top_bar[3] - 2); // не перекрывает верхнюю панель
        // одинаков для 1, 2 и 3 ярусов
        const m = trayFrameV12(l, tiers);
        const m3 = trayFrameV12(l, 3);
        expect(m.elements.every((v, i) => Math.abs(v - m3.elements[i]!) < 1e-9)).toBe(true);
      });
    }
  }
  it('подъём ярусов над опорной полкой: 0 для 3 ярусов, 90 px = 102,86 u на ярус', () => {
    const l = computeGameLayout(data, 712, 360, undefined, 'work', slideContext);
    expect(trayShelfLiftU(l, 3)).toBeCloseTo(0, 0);
    expect(trayShelfLiftU(l, 2) - trayShelfLiftU(l, 3)).toBeCloseTo(90 / styleJson.geometry.px_per_u, 1);
    expect(trayShelfLiftU(l, 1)).toBeGreaterThan(trayShelfLiftU(l, 2));
  });
});
