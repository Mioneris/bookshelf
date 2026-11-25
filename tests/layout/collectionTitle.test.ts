// R-35 (v20): заголовок «Моей полки» — на плашке <о>.collection.title_plaque, по центру, кегль screen_title_plaque, глубина счётчика.
import { describe, expect, it } from 'vitest';
import { computeGameLayout, type LayoutData } from '../../src/layout/layout';
import { collectionView, frameOf } from '../../src/layout/screens';
import { uiNumbers as n } from '../../src/app/uiNumbers';
import styleJson from '../../assets/style.json';

const data = { ref_screen: styleJson.geometry.ref_screen, layouts: styleJson.geometry.layouts } as unknown as LayoutData;
const fam = (family: string) => ({ family, back: '#6B452A', name: family, editions: [1, 2, 3, 4].map((i) => ({ id: `${family}_${i}`, owned: false })), trinket: 'item_candle', trinketW: 26 });
const st = { families: ['wood', 'study', 'kids'].map(fam), title: 'Моя полка', playLabel: 'p', zoom: null };

describe('«Моя полка»: заголовок на плашке', () => {
  it('плашка в rect ключа, текст по её центру, 15 px / 700 / ink, на глубине счётчика', () => {
    for (const [w, h, o] of [[360, 640, 'portrait'], [712, 360, 'landscape']] as const) {
      const l = computeGameLayout(data, w, h);
      const f = frameOf(data, l);
      const tp = styleJson.geometry.layouts[o].collection.title_plaque;
      const r = tp.rect;
      const v = collectionView(data, l, st, n);
      const [cx, cy] = f.p(r[0]! + r[2]! / 2, r[1]! + r[3]! / 2);
      const plaque = v.models.find((m) => m.model === tp.model && m.depth === n.depth.ui_face)!;
      expect(plaque, o).toBeDefined();
      expect([plaque.cx, plaque.cy]).toEqual([cx, cy]);
      const counter = v.models.find((m) => m.model === 'ui_counter')!;
      expect(plaque.depth).toBe(counter.depth);
      const t = v.texts.find((x) => x.text === st.title)!;
      expect([t.cx, t.cy]).toEqual([cx, cy]);
      expect(t.size).toBeCloseTo(styleJson.ui.font.sizes.screen_title_plaque * f.zs, 9);
      expect(styleJson.ui.font.sizes.screen_title_plaque).toBe(15);
      expect(t.weight).toBe(700);
      expect(t.color).toBe(n.colors.ink);
      expect(t.align).toBeUndefined();
    }
  });
});
