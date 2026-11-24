import { afterEach, describe, expect, it } from 'vitest';
import { installDet, seededRandom } from '../../src/dev/det';

describe('детерминированный режим стенда кадров', () => {
  const orig = Math.random;
  afterEach(() => {
    Math.random = orig;
  });
  it('одно зерно — одна последовательность, разные — разные', () => {
    const a = seededRandom(7), b = seededRandom(7), c = seededRandom(8);
    const sa = Array.from({ length: 50 }, a), sb = Array.from({ length: 50 }, b), sc = Array.from({ length: 50 }, c);
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual(sc);
    expect(sa.every((x) => x >= 0 && x < 1)).toBe(true);
  });
  it('?det=N включает режим и подменяет Math.random; без ключа и с мусором — нет', () => {
    for (const q of ['', 'det=0', 'det=abc', 'det=-3']) expect(installDet(new URLSearchParams(q)), q).toBe(false);
    expect(Math.random).toBe(orig);
    expect(installDet(new URLSearchParams('det=1'))).toBe(true);
    const x = Array.from({ length: 5 }, () => Math.random());
    installDet(new URLSearchParams('det=1'));
    expect(Array.from({ length: 5 }, () => Math.random())).toEqual(x);
  });
});
