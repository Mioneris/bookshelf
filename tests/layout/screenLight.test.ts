import { describe, expect, it } from 'vitest';
import { resolveScreenLight } from '../../src/scene/screenLight';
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
