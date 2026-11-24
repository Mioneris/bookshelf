// R-33 а: когда «Крупно» открыто и как закрывается.
import { describe, expect, it } from 'vitest';
import { revealActive, revealTap, type RevealCtx } from '../../src/app/reveal';

const ctx: RevealCtx = { screen: 'result', overlay: 'none', resultOpen: true, phase: 'revealed', edition: 'wood_1' };

describe('R-33 а: состояние показа «Крупно»', () => {
  it('открыто только когда выпало издание на открытой панели результата без окон', () => {
    expect(revealActive(true, ctx)).toBe(true);
    expect(revealActive(false, ctx)).toBe(false);
    expect(revealActive(true, { ...ctx, edition: null })).toBe(false); // «Не выпало» — без затемнения
    expect(revealActive(true, { ...ctx, phase: 'offer' })).toBe(false);
    expect(revealActive(true, { ...ctx, resultOpen: false })).toBe(false);
    expect(revealActive(true, { ...ctx, overlay: 'pause' })).toBe(false);
    expect(revealActive(true, { ...ctx, screen: 'game' })).toBe(false);
  });
  it('касание «в любом месте» закрывает показ; другие зоны и закрытый показ флаг не меняют', () => {
    expect(revealTap(true, 'reveal_close', true)).toBe(false);
    expect(revealTap(true, 'to_menu', true)).toBe(true);
    expect(revealTap(false, 'reveal_close', false)).toBe(false);
    expect(revealTap(false, 'reveal_close', true)).toBe(true);
  });
  it('цепочка: «Открыть» → показ → касание → блок rare_kept, повторное касание ничего не открывает', () => {
    let flag = true; // roll(): выпало
    expect(revealActive(flag, ctx)).toBe(true);
    flag = revealTap(revealActive(flag, ctx), 'reveal_close', flag);
    expect(flag).toBe(false);
    expect(revealActive(flag, ctx)).toBe(false);
  });
});
