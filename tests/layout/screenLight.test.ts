import { describe, expect, it } from 'vitest';
import { resolveScreenLight, resolveThemeLight } from '../../src/scene/screenLight';
import { style } from '../../src/data/style';

type E = { light?: number; lamp?: boolean };
const screens = (style.render3d.ui as unknown as { screens: Record<string, E> }).screens;

describe('свет экранов (Ф2е)', () => {
  it('нет записи или ключей R-19 — множитель 1, рендер не меняется', () => {
    const bare = { menu: { light: 0.9 }, result: { light: 0.8, lamp: false } };
    for (const m of ['game', 'collection', 'loading'] as const) expect(resolveScreenLight(bare, m)).toEqual({ light: 1, beam: 1, bloom: 1, hemisphere: 1, env: 1, lamp: true });
    expect(resolveScreenLight(bare, 'menu').hemisphere).toBe(1);
    expect(resolveScreenLight(bare, 'result').env).toBe(1);
  });
  it('настоящий style.json: все множители конечные и положительные', () => {
    for (const m of ['menu', 'result', 'pause', 'game'] as const) {
      const r = resolveScreenLight(screens, m);
      for (const k of ['light', 'beam', 'bloom', 'hemisphere', 'env'] as const) expect(Number.isFinite(r[k]) && r[k] >= 0).toBe(true);
    }
  });
  it('меню берёт свои числа, результат без лампы', () => {
    expect(resolveScreenLight(screens, 'menu').light).toBe(screens['menu']!.light);
    expect(resolveScreenLight(screens, 'result').lamp).toBe(false);
  });
  it('пауза без записи: свет результата, bloom 0, лампа остаётся', () => {
    const p = resolveScreenLight(screens, 'pause');
    expect(p.light).toBe(screens['result']!.light);
    expect(p.bloom).toBe(0);
    expect(p.lamp).toBe(true);
  });
  it('ключи R-19 читаются: своя запись паузы и множители', () => {
    const s = { ...screens, pause: { bloom: 0.2, hemisphere: 0.5, env: 0.4 } } as never;
    expect(resolveScreenLight(s, 'pause')).toMatchObject({ bloom: 0.2, hemisphere: 0.5, env: 0.4, light: 1 });
  });
});

describe('R-44 п. 3: env_k и bloom_threshold светлых тем — только на экране игры', () => {
  const themes = (style.themes as unknown as Record<string, { env_k?: number; bloom_threshold?: number }>);
  const base = style.render3d.post.bloom.threshold;
  const LIGHT = ['wood_light', 'kids_rainbows', 'kids_unicorns'];
  const DARK = ['wood', 'study_panels', 'study_graphite'];
  const others = ['result', 'pause', 'menu', 'collection', 'loading'] as const;
  it('светлые темы: на экране игры env_k 0,7 и порог 1,6', () => {
    for (const id of LIGHT) expect(resolveThemeLight(themes[id]!, 'game', base)).toEqual({ envK: 0.7, bloomThreshold: 1.6 });
  });
  it('светлые темы на паузе, результате и в меню — база: множитель 1, порог из render3d.post.bloom', () => {
    for (const id of LIGHT) for (const m of others) expect(resolveThemeLight(themes[id]!, m, base)).toEqual({ envK: 1, bloomThreshold: base });
  });
  it('тёмные темы без ключей: на всех экранах без изменений', () => {
    for (const id of DARK) {
      expect(themes[id]!.env_k).toBeUndefined();
      for (const m of ['game', ...others] as const) expect(resolveThemeLight(themes[id]!, m, base)).toEqual({ envK: 1, bloomThreshold: base });
    }
  });
});
