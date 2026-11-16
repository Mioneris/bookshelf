import { describe, expect, it } from 'vitest';
import { roundHalfEven, spreadRanks } from '../../src/domain/rng';

describe('ранги (эталон prototype)', () => {
  it('3 оттенка из 0..5 = 0, 2, 5', () => expect(spreadRanks(3, 5)).toEqual([0, 2, 5]));
  it('6 из 0..5 — все', () => expect(spreadRanks(6, 5)).toEqual([0, 1, 2, 3, 4, 5]));
  it('1 ранг — середина', () => expect(spreadRanks(1, 4)).toEqual([2]));
  it('4 высоты из 0..4', () => expect(spreadRanks(4, 4)).toEqual([0, 1, 3, 4]));
  it('.5 к чётному', () => {
    expect(roundHalfEven(0.5)).toBe(0);
    expect(roundHalfEven(1.5)).toBe(2);
    expect(roundHalfEven(2.5)).toBe(2);
  });
});
