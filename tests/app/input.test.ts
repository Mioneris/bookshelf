import { describe, expect, it } from 'vitest';
import { hitRect, inRect, pickOnTier, tierAtY } from '../../src/app/inputMath';
import { ShakeDetector } from '../../src/app/shake';
import { config } from '../../src/data/config';

const MIN = config.input.pick_min_u;
// ярус: книга 24, журнал 12, журнал 12, комикс 10, книга 32 — плотно слева от −150
const row = [24, 12, 12, 10, 32];
const items = (() => {
  let x = -150;
  return row.map((w, i) => {
    const it = { id: i, x: x + w / 2, w };
    x += w;
    return it;
  });
})();

describe('захват предмета на ярусе (зона не уже pick_min_u)', () => {
  it('центры берут свой предмет', () => {
    for (const it of items) expect(pickOnTier(items, it.x, MIN)).toBe(it.id);
  });
  it('два тонких рядом делят зону пополам по общей границе', () => {
    const edge = items[1]!.x + items[1]!.w / 2; // граница журнал/журнал
    expect(pickOnTier(items, edge - 0.5, MIN)).toBe(1);
    expect(pickOnTier(items, edge + 0.5, MIN)).toBe(2);
  });
  it('тонкий шире своей толщины: журнал 12 u берётся в зоне pick_min_u вокруг центра, если сосед не мешает', () => {
    const solo = [{ id: 7, x: 0, w: 12 }];
    expect(pickOnTier(solo, MIN / 2 - 0.5, MIN)).toBe(7);
    expect(pickOnTier(solo, -(MIN / 2 - 0.5), MIN)).toBe(7);
    expect(pickOnTier(solo, MIN / 2 + 0.5, MIN)).toBeNull();
  });
  it('мимо всех — null; пустой ярус — null', () => {
    expect(pickOnTier(items, 150, MIN)).toBeNull();
    expect(pickOnTier([], 0, MIN)).toBeNull();
  });
  it('зоны не пересекаются и не оставляют дыр между соседями', () => {
    for (let x = -149; x < -150 + row.reduce((a, b) => a + b, 0); x += 0.5) expect(pickOnTier(items, x, MIN)).not.toBeNull();
  });
});

describe('ярус по высоте', () => {
  it('допуск — весь ярус; вне блока — null', () => {
    expect(tierAtY(0, 3, 90)).toBe(0);
    expect(tierAtY(89.9, 3, 90)).toBe(0);
    expect(tierAtY(90, 3, 90)).toBe(1);
    expect(tierAtY(269, 3, 90)).toBe(2);
    expect(tierAtY(271, 3, 90)).toBeNull();
    expect(tierAtY(-1, 3, 90)).toBeNull();
  });
});

describe('зона нажатия', () => {
  it('меньше 44 css растёт вокруг центра, больше — не трогается', () => {
    const r = hitRect([10, 10, 20, 20], 44);
    expect(r[2]).toBe(44);
    expect(r[0] + r[2] / 2).toBe(20);
    expect(hitRect([0, 0, 100, 60], 44)).toEqual([0, 0, 100, 60]);
    expect(inRect(r, 20, 20)).toBe(true);
  });
});

describe('тряска телефона', () => {
  const p = config.shake;
  it('три пика за окно — срабатывает; потом пауза cooldown_ms', () => {
    const d = new ShakeDetector(p);
    let fired = 0;
    for (let t = 0; t < 400; t += 20) if (d.feed(t, t % 100 < 40 ? p.accel_ms2 + 5 : 1)) fired++;
    expect(fired).toBe(1);
    expect(d.feed(500, p.accel_ms2 + 5)).toBe(false);
    expect(d.feed(550, 1)).toBe(false);
  });
  it('два пика или пики дальше окна — нет; ниже порога — нет', () => {
    const d = new ShakeDetector(p);
    const seq: number[] = [];
    for (const t of [0, 100]) seq.push(t);
    for (const t of seq) {
      d.feed(t, p.accel_ms2 + 1);
      expect(d.feed(t + 10, 0)).toBe(false);
    }
    for (const t of [1000, 2000, 3000, 4000]) {
      d.feed(t, p.accel_ms2 + 1);
      expect(d.feed(t + 10, 0)).toBe(false);
    }
    const quiet = new ShakeDetector(p);
    for (let t = 0; t < 2000; t += 20) expect(quiet.feed(t, p.accel_ms2 - 1)).toBe(false);
  });
});
