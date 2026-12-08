// R-49 (style v26): свет стыков — положение швов, кривая яркости, числа знака оттенка и света в данных.
import { describe, expect, it } from 'vitest';
import { style } from '../../src/data/style';
import { glowFade, glowLevel, glowSeams, type GlowItem, type JunctionRef } from '../../src/layout/junctionGlow';

const J = style.render3d.junction_v26;
const MK = (style as unknown as { books: { mark_v26: { band_px: number; tick_px: number; pitch_px: number; pad_top_px: number; tick_w_k: number; tick_w_max_px: number } } }).books.mark_v26;
const CAP = 360;
const HP = style.geometry.height_px;
const book = (w: number, hgt: number): GlowItem => ({ w, small: false, hgt });
const small = (w: number): GlowItem => ({ w, small: true, hgt: 0 });

describe('glowSeams', () => {
  const rows: GlowItem[][] = [[book(24, 0), book(32, 2), small(30), book(24, 3)], [book(40, 1)]];
  it('шов между соседями — правый край левого, x от центра яруса', () => {
    const j: JunctionRef[] = [{ a: [0, 0], b: [0, 1], ok: true }];
    const s = glowSeams(rows, j, CAP, HP, J.height_k);
    expect(s).toEqual([{ tier: 0, xU: -CAP / 2 + 24, hPx: Math.min(HP[0]!, HP[2]!) * J.height_k, kind: 'seam' }]);
  });
  it('через мелочь — середина мелочи', () => {
    const s = glowSeams(rows, [{ a: [0, 1], b: [0, 3], ok: true }], CAP, HP, J.height_k);
    expect(s).toHaveLength(1);
    expect(s[0]!.kind).toBe('small');
    expect(s[0]!.xU).toBeCloseTo(-CAP / 2 + 24 + 32 + 15, 9);
  });
  it('через границу ярусов — левый край первого предмета яруса b, ярус b', () => {
    const s = glowSeams(rows, [{ a: [0, 3], b: [1, 0], ok: true }], CAP, HP, J.height_k);
    expect(s).toEqual([{ tier: 1, xU: -CAP / 2, hPx: Math.min(HP[3]!, HP[1]!) * J.height_k, kind: 'carry' }]);
  });
  it('у неверного стыка света нет; битые индексы пропускаются', () => {
    expect(glowSeams(rows, [{ a: [0, 0], b: [0, 1], ok: false }, { a: [5, 0], b: [5, 1], ok: true }], CAP, HP, J.height_k)).toEqual([]);
  });
});

describe('glowLevel / glowFade', () => {
  const T = J.timing_ms;
  it('0 → flash_k за flash_at, спад к settle_to к settle_at и дальше ровно', () => {
    expect(glowLevel(0, T)).toBe(0);
    expect(glowLevel(T.flash_at, T)).toBeCloseTo(T.flash_k, 9);
    expect(glowLevel(T.settle_at, T)).toBeCloseTo(T.settle_to, 9);
    expect(glowLevel(T.settle_at + 5000, T)).toBe(T.settle_to);
  });
  it('нарастание не убывает, спад не растёт', () => {
    let prev = 0;
    for (let t = 0; t <= T.flash_at; t += 4) {
      expect(glowLevel(t, T)).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = glowLevel(t, T);
    }
    for (let t = T.flash_at; t <= T.settle_at; t += 4) {
      expect(glowLevel(t, T)).toBeLessThanOrEqual(prev + 1e-12);
      prev = glowLevel(t, T);
    }
  });
  it('угасание 1 → 0 за fade', () => {
    expect(glowFade(0, T)).toBe(1);
    expect(glowFade(T.fade / 2, T)).toBeCloseTo(0.5, 9);
    expect(glowFade(T.fade * 3, T)).toBe(0);
  });
});

describe('числа в данных', () => {
  it('свет: глубина как у метки подсказки (shelf_front + 2), яркость ≤ 1 вне вспышки, off без пятна', () => {
    expect(J.depth_u).toBe(style.render3d.depth_u.shelf_front + 2);
    expect(J.height_k).toBeLessThanOrEqual(1);
    expect(J.timing_ms.settle_to).toBeLessThanOrEqual(1);
    expect(J.profiles.full.alpha_k).toBeGreaterThanOrEqual(J.profiles.lite.alpha_k);
    expect(J.profiles.lite.alpha_k).toBeGreaterThanOrEqual(J.profiles.off.alpha_k);
    expect(J.profiles.off.foot).toBe(false);
  });
  it('знак оттенка: шесть черт умещаются в полосу, черта шире двух высот на самом тонком корешке (комикс 10 u)', () => {
    expect(MK.pad_top_px + 5 * MK.pitch_px + MK.tick_px).toBeLessThanOrEqual(MK.band_px);
    expect(MK.pitch_px).toBeGreaterThan(MK.tick_px);
    const comicW = 10 * style.geometry.px_per_u;
    expect(Math.min(comicW * MK.tick_w_k, MK.tick_w_max_px)).toBeGreaterThanOrEqual(2 * MK.tick_px);
  });
});

describe('ключ шва по id (Ф3н)', () => {
  it('у предметов с id — ключ «a>b», сдвиг яруса ключ не меняет', () => {
    const r1: GlowItem[][] = [[{ w: 24, small: false, hgt: 0, id: 7 }, { w: 32, small: false, hgt: 1, id: 9 }]];
    const r2: GlowItem[][] = [[{ w: 40, small: false, hgt: 2, id: 3 }, ...r1[0]!]];
    const a = glowSeams(r1, [{ a: [0, 0], b: [0, 1], ok: true }], CAP, HP, J.height_k);
    const b = glowSeams(r2, [{ a: [0, 1], b: [0, 2], ok: true }], CAP, HP, J.height_k);
    expect(a[0]!.key).toBe('7>9');
    expect(b[0]!.key).toBe('7>9');
    expect(b[0]!.xU - a[0]!.xU).toBe(40);
  });
});
