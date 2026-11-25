// R-33 а «Крупно»: раскладка — чистая функция размера окна; всё в окне, название не шире ref.w − 40, нажатия под затемнением закрыты.
import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData } from '../../src/layout/layout';
import { hitRectCss, separate } from '../../src/layout/hud';
import { frameOf, resultExtrasView, revealOverPanelView, revealView } from '../../src/layout/screens';
import { pickHit } from '../../src/app/inputMath';
import { uiNumbers as n } from '../../src/app/uiNumbers';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const WINDOWS: [number, number][] = [
  [360, 640], [712, 360], [412, 915], [360, 900], [640, 640], [568, 320], [640, 360], [915, 412], [1280, 720], [1920, 1080], [2560, 1080],
];
const st = { edition: { id: 'wood_1', name: 'Очень длинное название редкого издания про переплёт' }, labels: { fresh: 'Новое издание!', hint: 'Нажмите, чтобы продолжить' } };
const extras = { chance: 0.3, phase: 'revealed' as const, edition: st.edition, adAvailable: true, labels: { chance: 'c', open: 'o', ad: 'a', toMenu: 'm', miss: 'x', fresh: 'f' } };

describe('R-33 а «Крупно»: раскладка', () => {
  it('макет «Стиля» v20 (reveal_v20): портрет 360×640 — «Новое издание» 139, низ модели 381, название 410, подсказка 572; ландшафт 712×360 — 53,4 / 270,6 / 294,6 / 314,6 (в опорном экране)', () => {
    for (const [w, h, want] of [[360, 640, [139, 381, 410, 572]], [712, 360, [53.4, 270.6, 294.6, 314.6]]] as const) {
      const l = computeGameLayout(data, w, h);
      const f = frameOf(data, l);
      const v = revealView(data, l, st, n);
      const toRef = (y: number): number => (y - f.oy) / f.zs;
      const got = [toRef(v.texts[0]!.cy), toRef(v.models[0]!.cy), toRef(v.texts[1]!.cy), toRef(v.texts[2]!.cy)];
      got.forEach((g, i) => expect(Math.abs(g - want[i]!), `${w}×${h} #${i}: ${g}`).toBeLessThan(0.05));
    }
  });
  it('всё в окне, название не шире ref.w − 40, порядок сверху вниз, затемнение перед ящиком и панелью', () => {
    for (const [w, h] of WINDOWS) {
      const l = computeGameLayout(data, w, h);
      const f = frameOf(data, l);
      const [rw] = data.layouts[l.orientation].ref;
      const [W, H] = l.window; // логические px (css / k)
      const v = revealView(data, l, st, n);
      const m = v.models[0]!;
      const hMod = n.rare.h * m.scale; // высота модели на экране, px
      expect(m.cx, `${w}×${h} cx`).toBeGreaterThan(0);
      expect(m.cx).toBeLessThan(W);
      expect(m.cy, `${w}×${h} низ`).toBeLessThanOrEqual(H);
      expect(m.cy - hMod, `${w}×${h} верх`).toBeGreaterThanOrEqual(0);
      const [fresh, name, hint] = v.texts;
      for (const t of v.texts) {
        expect(t.cy, `${w}×${h} ${t.text}`).toBeGreaterThan(0);
        expect(t.cy).toBeLessThan(H);
        expect(t.cx).toBeGreaterThan(0);
        expect(t.cx).toBeLessThan(W);
      }
      expect(fresh!.cy).toBeLessThan(m.cy - hMod);
      expect(name!.cy).toBeGreaterThan(m.cy);
      expect(hint!.cy).toBeGreaterThan(name!.cy);
      expect(name!.maxW!, `${w}×${h} название`).toBeLessThanOrEqual((rw - 40) * f.zs + 1e-6);
      expect(name!.maxW!).toBeLessThanOrEqual(W);
      expect(v.dim!.depth).toBe(styleJson.geometry.layouts.result_reveal.dim_depth_u);
      expect(v.dim!.depth).toBeGreaterThan(styleJson.render3d.ui.overlay.panel_depth_u + 8 + 14); // перед панелью и кнопками
      expect(v.dim!.depth).toBeGreaterThan(189); // перед ящиком
      expect(v.dim!.alpha).toBe(styleJson.render3d.ui.overlay.dim_alpha.zoom);
      expect(m.depth).toBe(styleJson.render3d.ui.overlay.zoom_depth_u);
      expect(v.texts.every((t) => t.color === styleJson.ui.on_dim)).toBe(true);
    }
  });
  it('под затемнением нажатия закрыты: с моделями панели видна одна зона «в любом месте», любая точка окна даёт reveal_close', () => {
    for (const [w, h] of WINDOWS) {
      const l = computeGameLayout(data, w, h);
      const under = resultExtrasView(data, l, extras, n); // панель результата: «В меню» и пр. — зоны есть
      expect(under.hits.length).toBeGreaterThan(0);
      const top = revealView(data, l, st, n);
      const v = revealOverPanelView(data, l, extras, st, n);
      expect(v.hits).toEqual([{ id: 'reveal_close', rect: [0, 0, 0, 0] }]);
      // модели панели (кнопки) остаются под затемнением; издание из блока — нет (оно показано крупно), крупная модель одна
      expect(v.models.filter((m) => m.model.startsWith('rare_'))).toHaveLength(1);
      expect(v.models.length).toBe(under.models.length - 1 + top.models.length);
      expect(v.models.some((m) => m.model.startsWith('ui_button'))).toBe(true);
      expect(v.texts).toEqual(top.texts); // текст панели не рисуется
      const toCss = (rs: [number, number, number, number][]): [number, number, number, number][] => separate(rs.map((r) => hitRectCss(r, l.k, styleJson.render3d.ui.min_hit_css_px))) as never;
      // точки, где лежат кнопки панели под затемнением, и произвольные: нажатие всегда закрывает показ, а не «В меню»
      const k = l.k;
      const probes: [number, number][] = [[1, 1], [w - 1, h - 1], [w / 2, h / 2], ...under.hits.map((hh) => [(hh.rect[0] + hh.rect[2] / 2) * k, (hh.rect[1] + hh.rect[3] / 2) * k] as [number, number])];
      for (const [x, y] of probes) expect(pickHit(v.hits, toCss, x, y), `${w}×${h} (${x | 0},${y | 0})`).toBe('reveal_close');
      // без «Крупно» те же точки попадают в кнопки панели
      expect(pickHit(under.hits, toCss, (under.hits[0]!.rect[0] + 1) * k, (under.hits[0]!.rect[1] + 1) * k)).toBe(under.hits[0]!.id);
    }
  });
  it('после закрытия показ заменяется блоком rare_kept: модель издания и название в блоке панели', () => {
    const l = computeGameLayout(data, 360, 640);
    const under = resultExtrasView(data, l, extras, n);
    expect(under.models.some((m) => m.model === 'rare_wood_1')).toBe(true);
    expect(under.texts.some((t) => t.text === st.edition.name)).toBe(true);
  });
});
