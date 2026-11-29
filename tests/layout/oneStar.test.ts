// R-44 п. 4: карточка ★1 «Намёк на редкое» — силуэт «?» и подпись на месте блока rare_kept; раскладка — функция окна.
import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData } from '../../src/layout/layout';
import { frameOf, oneStarPlacement, resultExtrasView, TEXT_LINE_K } from '../../src/layout/screens';
import { uiNumbers as n } from '../../src/app/uiNumbers';
import styleJson from '../../assets/style.json';
import ru from '../../locales/ru.json';
import en from '../../locales/en.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const WINDOWS: [number, number][] = [
  [360, 640], [712, 360], [412, 915], [360, 900], [640, 640], [568, 320], [640, 360], [915, 412], [1280, 720], [1920, 1080], [2560, 1080],
];
const labels = { chance: 'c', open: 'o', ad: 'a', toMenu: 'm', miss: 'x', fresh: 'f' };
const TEXT = 'Со 2-й звезды — шанс на редкое издание';
const one = { chance: null, phase: 'none' as const, edition: null, adAvailable: true, labels, oneStar: TEXT };

describe('R-44 п. 4: карточка ★1', () => {
  it('строка локали в ru и en, text_id из данных на неё указывает', () => {
    expect(ru['ui.result_one_star']).toBe('Со 2-й звезды — шанс на редкое издание');
    expect(en['ui.result_one_star']).toBe('From 2 stars: a chance at a rare edition');
    for (const o of ['portrait', 'landscape'] as const) expect((styleJson.geometry.layouts[o].result as unknown as { one_star_v23: { text_id: string } }).one_star_v23.text_id).toBe('ui.result_one_star');
  });
  it('на списке окон: силуэт и подпись есть, лежат в окне, подпись под силуэтом, не пустая; без подписи карточка пуста как раньше', () => {
    for (const [w, h] of WINDOWS) {
      const l = computeGameLayout(data, w, h);
      const f = frameOf(data, l);
      const v = resultExtrasView(data, l, one, n);
      const sil = v.models.filter((m) => m.model === 'rare_silhouette');
      expect(sil.length, `${w}×${h}`).toBe(1);
      const t = v.texts.find((x) => x.text === TEXT);
      expect(t, `${w}×${h}: подпись`).toBeDefined();
      expect(t!.cy).toBeGreaterThan(sil[0]!.cy); // подпись под силуэтом
      for (const p of [[sil[0]!.cx, sil[0]!.cy], [t!.cx, t!.cy]] as const) {
        expect(p[0]).toBeGreaterThan(0);
        expect(p[0]).toBeLessThan(w);
        expect(p[1]).toBeGreaterThan(0);
        expect(p[1]).toBeLessThan(h);
      }
      expect(t!.maxW).toBeLessThanOrEqual(f.zs * 264 + 1e-6); // не шире зоны блока
      const empty = resultExtrasView(data, l, { ...one, oneStar: null }, n);
      expect(empty.models.some((m) => m.model === 'rare_silhouette')).toBe(false);
      expect(empty.texts.some((x) => x.text === TEXT)).toBe(false);
    }
  });
  it('Ф3и-1: подпись (две строки) целиком внутри карточки с зазором до низа не меньше отступа блока редкого; силуэт выше подписи и внутри блока', () => {
    for (const o of ['portrait', 'landscape'] as const) {
      const r = styleJson.geometry.layouts[o].result as unknown as { panel: [number, number, number, number]; divider: [number, number, number, number]; one_star_v23: { zone: [number, number, number, number]; model_bottom_px: number; name_bottom_px: number; lines_max: number; scale: number } };
      const O = r.one_star_v23;
      const P = oneStarPlacement(r.panel, O, n.font.rare_name);
      const panelBottom = r.panel[1] + r.panel[3];
      const blockPad = panelBottom - (O.zone[1] + O.zone[3]);
      expect(P.gap, o).toBe(blockPad);
      expect(panelBottom - P.textBottom, o).toBeGreaterThanOrEqual(blockPad - 1e-9);
      expect(P.textBottom - P.textTop, o).toBeCloseTo(O.lines_max * n.font.rare_name * TEXT_LINE_K, 9);
      expect(P.modelBottom, o).toBeLessThanOrEqual(P.textTop + 1e-9); // силуэт не перекрыт подписью
      expect(P.modelBottom - n.rare.h * O.scale, o).toBeGreaterThanOrEqual(O.zone[1] - 1e-9); // силуэт внутри блока сверху
    }
    // те же числа доходят до вида на всех окнах: подпись в окне и не ниже низа карточки в пересчёте на окно
    for (const [w, h] of WINDOWS) {
      const l = computeGameLayout(data, w, h);
      const f = frameOf(data, l);
      const o = l.orientation;
      const r = styleJson.geometry.layouts[o].result as unknown as { panel: [number, number, number, number] };
      const v = resultExtrasView(data, l, one, n);
      const t = v.texts.find((x) => x.text === TEXT)!;
      const bottomPanel = f.p(0, r.panel[1] + r.panel[3])[1];
      expect(t.cy + (2 * t.size * TEXT_LINE_K) / 2, `${w}×${h}`).toBeLessThanOrEqual(bottomPanel + 1e-6);
    }
  });
  it('на ★2 и выше (фаза offer, шанс есть) карточки ★1 нет, кнопки редкого на месте', () => {
    const l = computeGameLayout(data, 360, 640);
    const v = resultExtrasView(data, l, { ...one, chance: 0.3, phase: 'offer', oneStar: null }, n);
    expect(v.models.some((m) => m.model === 'rare_silhouette')).toBe(false);
    expect(v.hits.some((hh) => hh.id === 'rare_open')).toBe(true);
  });
});
