// R-32: на экране результата ящик с кучей не рисуется; стеллаж остаётся (его боковины в портрете).
import { describe, expect, it } from 'vitest';
import { trayDrawn } from '../../src/scene/screenLight';
import type { ScreenMode } from '../../src/scene/stage';

describe('R-32: видимость ящика и кучи по состоянию экрана', () => {
  it('игра и пауза — рисуются; результат, меню, «Моя полка», загрузка — нет', () => {
    const modes: [ScreenMode, boolean][] = [['game', true], ['pause', true], ['result', false], ['menu', false], ['collection', false], ['loading', false]];
    for (const [m, want] of modes) expect(trayDrawn(m), m).toBe(want);
  });
});
