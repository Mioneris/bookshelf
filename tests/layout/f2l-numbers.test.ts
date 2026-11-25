// Ф2л: числа R-34 (style.json v19) и ads (config.json v8) читаются из данных и равны прежним числам кода.
import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData } from '../../src/layout/layout';
import { gameRects } from '../../src/layout/hud';
import { collectionView } from '../../src/layout/screens';
import { uiNumbers as n } from '../../src/app/uiNumbers';
import { config } from '../../src/data/config';
import { style } from '../../src/data/style';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;

describe('Ф2л: R-34 и config v8 — значения равны прежним числам', () => {
  it('ступени глубины и ключи (сверка один раз)', () => {
    expect(style.render3d.ui.steps).toMatchObject({ icon_thick_u: 1.8, star_thick_u: 2.6, panel_lift_u: 8, content_lift_u: 14, text_lift_u: 0.4, collection_back_u: -60, collection_plaque_lift_u: 8 });
    expect(style.geometry.layouts.top_bar.chip_inset_px).toBe(44);
    expect(style.geometry.layouts.slot_hint.lift_px).toBe(36);
    for (const o of ['portrait', 'landscape'] as const) {
      const c = (style.geometry.layouts[o] as unknown as { collection: Record<string, number> }).collection;
      expect([c.plaque_x_px, c.plaque_below_px, c.plaque_row_dy_px]).toEqual([14, 8, 2]);
    }
    expect(config.ads).toMatchObject({ noEventMs: 2000, openMs: 30000 });
  });
  it('UiNumbers берёт ступени из данных', () => {
    expect([n.icon_thick, n.star_thick, n.panel_lift, n.content_lift, n.collection_back, n.collection_plaque_lift]).toEqual([1.8, 2.6, 8, 14, -60, 8]);
  });
  it('чипы целей: отступ 44 × масштаб зон от краёв верхней полосы (формула прежнего кода), берётся из данных', () => {
    for (const [w, h] of [[360, 640], [712, 360], [412, 915]] as const) {
      const l = computeGameLayout(data, w, h);
      const zs = l.zoneScale, tb = l.zones.top_bar;
      const r = gameRects(data, l, 2);
      const chipW = 112 * zs;
      expect(r.chips[0]![0]).toBeCloseTo(tb[0] + 44 * zs, 6);
      expect(r.chips[1]![0] + chipW).toBeCloseTo(tb[0] + tb[2] - 44 * zs, 6);
      // другое значение ключа — другое место (ключ действительно читается)
      const d2 = structuredClone(data);
      d2.layouts.top_bar.chip_inset_px = 20;
      expect(gameRects(d2, l, 2).chips[0]![0]).toBeCloseTo(tb[0] + 20 * zs, 6);
    }
  });
  it('«Моя полка»: плашка по ключам (прежние 14 / 8 / +2 при тех же значениях)', () => {
    const rowPlaque = (m: { model: string; depth: number }): boolean => m.model === 'ui_plaque' && m.depth !== n.depth.ui_face; // плашка заголовка (R-35) — не ряд
    const l = computeGameLayout(data, 360, 640);
    const fam = (family: string) => ({ family, back: '#6B452A', name: family, editions: [1, 2, 3, 4].map((i) => ({ id: `${family}_${i}`, owned: false })), trinket: 'item_candle', trinketW: 26 });
    const st = { families: ['wood', 'study', 'kids'].map(fam), title: 't', playLabel: 'p', zoom: null };
    const v = collectionView(data, l, st, n);
    expect(v.models.filter(rowPlaque)).toHaveLength(3);
    const base = v.models.filter(rowPlaque).map((m) => m.cy);
    const d2 = structuredClone(data);
    (d2.layouts.portrait as unknown as { collection: { plaque_row_dy_px: number } }).collection.plaque_row_dy_px = 12;
    const moved = collectionView(d2, l, st, n).models.filter(rowPlaque).map((m) => m.cy);
    expect(moved.every((y, i) => y !== base[i])).toBe(true);
  });
});
