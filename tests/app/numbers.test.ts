// Ф2к: числа из данных равны прежним числам кода, поведение таймлайнов не изменилось.
import { describe, expect, it } from 'vitest';
import { config } from '../../src/data/config';
import { style } from '../../src/data/style';
import { handProgress, nearTimeline } from '../../src/app/inputMath';

/** Прежняя формула руки (play.ts до Ф2к): период 1800 мс, пауза 0,15 / 0,85. */
const oldHand = (clock: number): number => {
  const k = (clock % 1800) / 1800;
  return k < 0.15 ? 0 : k > 0.85 ? 1 : (k - 0.15) / 0.7;
};

describe('Ф2к: тайминги из config.json равны прежним числам кода', () => {
  it('значения в данных (сверка один раз)', () => {
    expect(config.ui.banner_ms).toBe(2000);
    expect(config.ui.near_banner_ms).toBe(2600);
    expect(config.ui.near_highlight_ms).toBe(1500);
    expect(config.tutorial.hand_period_ms).toBe(1800);
    expect(config.tutorial.hand_pause).toBe(0.15);
    expect(config.audio.fallback_effect_ms).toBe(250);
    expect(config.audio.fallback_effect_ms / 1000).toBe(0.25);
  });
  it('рука обучения: цикл 1,8 с, пауза 15 % — как прежде', () => {
    for (let t = 0; t < 6000; t += 37) expect(handProgress(t, config.tutorial.hand_period_ms, config.tutorial.hand_pause)).toBeCloseTo(oldHand(t), 12);
    expect(handProgress(0, 1800, 0.15)).toBe(0);
    expect(handProgress(0.15 * 1800 - 1, 1800, 0.15)).toBe(0);
    expect(handProgress(0.85 * 1800 + 1, 1800, 0.15)).toBe(1);
    expect(handProgress(900, 1800, 0.15)).toBeCloseTo(0.5, 12);
    expect(handProgress(1800 + 900, 1800, 0.15)).toBeCloseTo(0.5, 12);
  });
  it('«почти»: баннер 2,6 с, подсветка цели ещё 1,5 с', () => {
    const t = nearTimeline(10_000, config.ui.near_banner_ms, config.ui.near_highlight_ms);
    expect(t.bannerUntil).toBe(12_600);
    expect(t.highlightUntil).toBe(14_100);
  });
  it('рука: размер и глубины из style.json равны прежним', () => {
    expect(style.ui.icons.use_px.hand).toBe(44);
    expect(style.ui.icons.size_px).toBe(20);
    expect(style.render3d.depth_u.hand_drag).toBe(100);
    expect(style.render3d.depth_u.hand_drag + style.render3d.depth_u.tutorial_hand_lift).toBe(104);
  });
});

import { AudioEngine } from '../../src/audio/engine';
describe('Ф2к: голос эффекта до декодирования', () => {
  it('durationMs до загрузки файла = audio.fallback_effect_ms (прежние 250 мс)', () => {
    const e = new AudioEngine({ cfg: config.audio, url: () => '', onLoading: () => undefined });
    expect(e.durationMs('book_thud')).toBe(250);
    expect(e.durationMs('нет_такого')).toBe(config.audio.fallback_effect_ms);
    const custom = new AudioEngine({ cfg: { ...config.audio, fallback_effect_ms: 400 }, url: () => '', onLoading: () => undefined });
    expect(custom.durationMs('book_thud')).toBe(400);
  });
});
