import { describe, expect, it } from 'vitest';
import { cfg, levels } from './helpers';
import { Match } from '../../src/domain/match';
import { referenceShelf } from '../../src/domain/arrange';
import { tierUsed } from '../../src/domain/capacity';
import { hashSeed } from '../../src/domain/rng';
import { evalLevel } from '../../src/domain/score';
import type { Item } from '../../src/domain/types';

const data = { domain: cfg, levels };
const CAP = cfg.geometry.tier_cap_u;

function sorting(level = 8, seed = 11): Match {
  const m = new Match(data);
  m.startLevel(level, seed, 5);
  m.shake();
  m.released();
  m.settled();
  return m;
}
/** x, при котором индекс вставки в ярус из n предметов равен i. */
function xFor(m: Match, tier: number, i: number): number {
  const row = m.shelf[tier]!;
  if (i >= row.length) return CAP / 2;
  let used = 0;
  for (let k = 0; k < i; k++) used += row[k]!.w;
  return -CAP / 2 + used + row[i]!.w / 2 - 0.5;
}
const place = (m: Match, id: number, tier: number, i: number) => {
  expect(m.grab(id)).toBe(true);
  return m.drop(tier, xFor(m, tier, i));
};

describe('Match: фазы', () => {
  it('ready → shaking → falling → sorting', () => {
    const m = new Match(data);
    m.startLevel(5, 3, 4);
    expect(m.phase).toBe('ready');
    expect(m.trayIds).toEqual([]);
    expect(m.shelf.flat()).toHaveLength(m.allItems().length);
    expect(m.shake()).toBe(true);
    expect(m.phase).toBe('shaking');
    expect(m.shelf.every((t) => t.length === 0)).toBe(true);
    expect(m.trayIds).toEqual(m.allItems().map((i) => i.id));
    m.settled();
    expect(m.phase).toBe('shaking');
    m.released();
    expect(m.phase).toBe('falling');
    expect(m.grab(0)).toBe(false);
    m.settled();
    expect(m.phase).toBe('sorting');
  });
  it('повторная встряска отклоняется', () => {
    const m = sorting();
    expect(m.shake()).toBe(false);
    const m2 = new Match(data);
    m2.startLevel(3, 1, 1);
    expect(m2.shake()).toBe(true);
    expect(m2.shake()).toBe(false);
    expect(m.shakesUsed).toBe(true);
  });
  it('ошибочные вызовы ничего не меняют', () => {
    const m = new Match(data);
    m.startLevel(8, 1, 1);
    expect(m.grab(0)).toBe(false);
    expect(m.done()).toEqual({ kind: 'blocked' });
    expect(m.hint()).toBe(false);
    expect(m.reshake(9)).toBe(false);
    expect(m.next(1, 1)).toBe(false);
    m.again();
    expect(m.phase).toBe('ready');
  });
});

describe('Match: полка', () => {
  it('вынуть с яруса и вернуть в лоток', () => {
    const m = sorting();
    place(m, 0, 0, 0);
    place(m, 1, 0, 1);
    expect(m.shelf[0]!.map((i) => i.id)).toEqual([0, 1]);
    expect(m.grab(0)).toBe(true);
    expect(m.shelf[0]!.map((i) => i.id)).toEqual([1]);
    expect(m.handOrigin).toEqual({ kind: 'shelf', tier: 0, index: 0 });
    expect(m.drop(null, 0)).toEqual({ kind: 'tray' });
    expect(m.hand).toBeNull();
    expect(m.trayIds).toContain(0);
    expect(m.slots().get(1)).toEqual({ tier: 0, x: -CAP / 2 + m.item(1).w / 2 });
  });
  it('перестановка между ярусами', () => {
    const m = sorting();
    place(m, 0, 0, 0);
    place(m, 1, 0, 1);
    expect(place(m, 0, 1, 0)).toEqual({ kind: 'placed', tier: 1, index: 0 });
    expect(m.shelf[0]!.map((i) => i.id)).toEqual([1]);
    expect(m.shelf[1]!.map((i) => i.id)).toEqual([0]);
  });
  it('индекс вставки — по центрам, плотно слева', () => {
    const m = sorting();
    for (let k = 0; k < 3; k++) place(m, k, 0, k);
    const w = [0, 1, 2].map((k) => m.item(k).w);
    const c = [w[0]! / 2, w[0]! + w[1]! / 2, w[0]! + w[1]! + w[2]! / 2].map((v) => v - CAP / 2);
    const probe = (x: number) => {
      m.grab(5);
      const r = m.drop(0, x);
      m.grab(5);
      m.drop(null, 0);
      return r.kind === 'placed' ? r.index : -1;
    };
    expect(probe(c[0]! - 0.1)).toBe(0);
    expect(probe(c[0]! + 0.1)).toBe(1);
    expect(probe(c[1]! + 0.1)).toBe(2);
    expect(probe(c[2]! + 0.1)).toBe(3);
    expect(probe(-1000)).toBe(0);
    expect(probe(1000)).toBe(3);
    const s = m.slots();
    expect(s.get(0)!.x).toBeCloseTo(c[0]!);
    expect(s.get(2)!.x).toBeCloseTo(c[2]!);
  });
  /** Ярус 0 набит самыми широкими предметами; остаток свободного места меньше любого оставшегося в лотке. */
  function fillTier0(m: Match): void {
    const byW = m.trayIds.slice().sort((a, b) => m.item(b).w - m.item(a).w);
    for (const id of byW) if (tierUsed(m.shelf[0]!) + m.item(id).w <= CAP + 1e-9) place(m, id, 0, m.shelf[0]!.length);
  }
  it('не помещается: предмет из лотка возвращается в лоток', () => {
    const m = sorting(15, 4);
    fillTier0(m);
    const free = CAP - tierUsed(m.shelf[0]!);
    expect(free).toBeLessThan(CAP);
    const big = m.trayIds.find((id) => m.item(id).w > free + 1e-9);
    expect(big).toBeDefined();
    const before = m.shelf[0]!.map((i) => i.id);
    expect(m.grab(big!)).toBe(true);
    expect(m.drop(0, 0)).toEqual({ kind: 'rejected' });
    expect(m.hand).toBeNull();
    expect(m.trayIds).toContain(big);
    expect(m.shelf[0]!.map((i) => i.id)).toEqual(before);
  });
  it('не помещается: предмет с яруса возвращается на прежний индекс', () => {
    const m = sorting(15, 4);
    fillTier0(m);
    for (const id of m.trayIds.slice()) if (m.shelf[1]!.length < 3) place(m, id, 1, m.shelf[1]!.length);
    const row1 = m.shelf[1]!.map((i) => i.id);
    expect(row1.length).toBe(3);
    expect(m.grab(row1[1]!)).toBe(true);
    expect(m.handOrigin).toEqual({ kind: 'shelf', tier: 1, index: 1 });
    expect(m.shelf[1]!.map((i) => i.id)).toEqual([row1[0], row1[2]]);
    expect(m.drop(0, 0)).toEqual({ kind: 'rejected' });
    expect(m.hand).toBeNull();
    expect(m.shelf[1]!.map((i) => i.id)).toEqual(row1);
  });
  it('cancel возвращает предмет в лоток', () => {
    const m = sorting();
    m.grab(3);
    m.cancel();
    expect(m.hand).toBeNull();
    expect(m.trayIds).toContain(3);
    expect(m.grab(3)).toBe(true);
    expect(m.grab(4)).toBe(false);
  });
});

describe('Match: «Готово»', () => {
  it('только при пустом лотке книг; мелочи не мешают', () => {
    const m = sorting(8, 2);
    expect(m.canDone()).toBe(false);
    expect(m.done()).toEqual({ kind: 'blocked' });
    expect(m.trayIds.some((id) => m.item(id).kind === 'item')).toBe(true);
    const ref = referenceShelf(levels[7]!, m.set.books, cfg, m.setSeed);
    ref.forEach((row, t) => row.forEach((b, i) => place(m, b.id, t, i)));
    expect(m.trayIds.every((id) => m.item(id).kind === 'item')).toBe(true);
    expect(m.canDone()).toBe(true);
    m.grab(m.set.books[0]!.id);
    expect(m.canDone()).toBe(true);
    expect(m.done()).toEqual({ kind: 'blocked' });
  });
  it('stars 0 → almost, фаза и состояние не меняются', () => {
    const m = sorting(8, 2);
    // в обратном порядке чтения: цвет плохой
    const ref = referenceShelf(levels[7]!, m.set.books, cfg, m.setSeed);
    const rev = ref.flat().reverse();
    let t = 0;
    for (const b of rev) {
      while (tierUsed(m.shelf[t]!) + b.w > CAP) t++;
      place(m, b.id, t, m.shelf[t]!.length);
    }
    const r = m.done();
    expect(r.kind).toBe('almost');
    if (r.kind === 'almost') {
      expect(r.stars).toBe(0);
      expect(r.missing.length).toBeGreaterThan(0);
      for (const k of r.missing) expect(levels[7]!.goals.map((g) => g.id)).toContain(k);
    }
    expect(m.phase).toBe('sorting');
    expect(m.best[8]).toBeUndefined();
    expect(m.stars).toBe(0);
    expect(m.canDone()).toBe(true);
  });
});

function solve(m: Match, trinketsOnShelf = false): void {
  const ref = referenceShelf(levels[m.level - 1]!, m.set.books, cfg, m.setSeed);
  ref.forEach((row, t) => row.forEach((b, i) => place(m, b.id, t, i)));
  if (trinketsOnShelf) for (const id of m.trayIds.slice()) if (m.item(id).kind === 'item') m.drop(null, 0);
}

describe('Match: результат, best, next', () => {
  it('passed, best, next, again/next только из нужных фаз', () => {
    const m = sorting(1, 7);
    solve(m);
    const r = m.done();
    expect(r).toEqual({ kind: 'finished', stars: 3, passed: true, newBest: true });
    expect(m.phase).toBe('finished');
    expect(m.best[1]).toBe(3);
    expect(m.canNext()).toBe(true);
    expect(m.grab(0)).toBe(false);
    expect(m.done()).toEqual({ kind: 'blocked' });
    expect(m.next(21, 22)).toBe(true);
    expect(m.level).toBe(2);
    expect(m.phase).toBe('ready');
    expect(m.setSeed).toBe(21);
    expect(m.orderSeed).toBe(22);
    expect(m.best[1]).toBe(3);
  });
  it('best обновляется только при росте звёзд', () => {
    const m = sorting(1, 7);
    solve(m);
    m.done();
    m.best[1] = 3;
    m.again();
    solve(m);
    expect((m.done() as { newBest: boolean }).newBest).toBe(false);
    m.again();
    // хуже: поменять местами первые два
    const ref = referenceShelf(levels[0]!, m.set.books, cfg, m.setSeed).flat().reverse();
    let t = 0;
    for (const b of ref) {
      while (tierUsed(m.shelf[t]!) + b.w > CAP) t++;
      place(m, b.id, t, m.shelf[t]!.length);
    }
    const r = m.done();
    if (r.kind === 'finished') {
      expect(r.stars).toBeLessThan(3);
      expect(m.best[1]).toBe(3);
    }
  });
  it('после последнего уровня «Дальше» нет (экран «Все уровни пройдены» ведёт оболочка)', () => {
    const last = levels[levels.length - 1]!.id;
    const m = sorting(last, 5);
    solve(m);
    expect(m.done().kind).toBe('finished');
    expect(m.next(1, 2)).toBe(false);
    expect(m.level).toBe(last);
    expect(m.phase).toBe('finished');
  });
});

describe('Match: «Ещё раз», подсказка, «Ещё встряска»', () => {
  it('«Ещё раз» не меняет набор', () => {
    const m = sorting(9, 33);
    const ids = m.allItems().map((i) => i.id);
    const seed = m.setSeed;
    const evAfterShake = m.evaluate();
    const tray = m.trayIds.slice();
    solve(m);
    m.hint();
    expect(m.done().kind).toBe('finished');
    m.again();
    expect(m.phase).toBe('sorting');
    expect(m.setSeed).toBe(seed);
    expect(m.allItems().map((i) => i.id)).toEqual(ids);
    expect(m.shelf.every((t) => t.length === 0)).toBe(true);
    expect(m.trayIds).toEqual(tray);
    expect(m.hand).toBeNull();
    expect(m.stars).toBe(0);
    expect(m.hintUsed).toBe(false);
    expect(m.hintShown).toBe(false);
    expect(m.reshakeUsed).toBe(false);
    expect(m.shakesUsed).toBe(true);
    expect(m.shake()).toBe(false);
    expect(m.evaluate()).toEqual(evAfterShake);
    // тот же набор — та же оценка, что у независимой партии сразу после встряски
    const m2 = sorting(9, 33);
    expect(m.evaluate()).toEqual(m2.evaluate());
    expect(m.best[9]).toBe(3);
  });
  it('«Ещё раз» из sorting возвращает расставленное в лоток', () => {
    const m = sorting(4, 6);
    const tray = m.trayIds.slice();
    place(m, tray[0]!, 0, 0);
    m.grab(tray[1]!);
    m.again();
    expect(m.trayIds).toEqual(tray);
    expect(m.hand).toBeNull();
  });
  it('подсказка один раз за попытку: награда выдаёт заряды, слоты сразу не показываются', () => {
    const m = sorting(8, 2);
    expect(m.hintChargesLeft()).toBe(0);
    expect(m.hint()).toBe(true);
    expect(m.hintUsed && m.hintShown).toBe(true);
    expect(m.hintChargesLeft()).toBe(cfg.hint.charges);
    expect(m.hintMark()).toBeNull();
    expect(m.hint()).toBe(false);
    m.again();
    expect(m.hintChargesLeft()).toBe(0);
    expect(m.hint()).toBe(true);
  });
  it('reshake один раз, новый набор', () => {
    const m = sorting(8, 2);
    m.hint();
    place(m, m.trayIds[0]!, 0, 0);
    const old = JSON.stringify(m.set);
    let seed = 999;
    const probe = new Match(data);
    for (;; seed++) {
      probe.startLevel(8, seed, 1);
      if (JSON.stringify(probe.set) !== old) break;
    }
    expect(m.reshake(seed)).toBe(true);
    expect(m.setSeed).toBe(seed);
    expect(JSON.stringify(m.set)).not.toBe(old);
    expect(m.phase).toBe('shaking');
    expect(m.reshakeUsed).toBe(true);
    expect(m.shelf.every((t) => t.length === 0)).toBe(true);
    expect(m.trayIds).toEqual(m.allItems().map((i) => i.id));
    expect(m.hintUsed).toBe(true);
    expect(m.hintShown).toBe(false);
    expect(m.orderSeed).toBe(5);
    expect(m.reshake(seed + 1)).toBe(false);
    m.released();
    m.settled();
    expect(m.reshake(seed + 1)).toBe(false);
    expect(m.phase).toBe('sorting');
    expect(m.hint()).toBe(false);
  });
  it('reshake не работает в finished', () => {
    const m = sorting(1, 7);
    solve(m);
    m.done();
    expect(m.reshake(5)).toBe(false);
  });
});

describe('Match: тест-бот по эталону даёт ★★★', () => {
  for (const lv of levels) {
    it(`ур. ${lv.id}: 40 наборов`, () => {
      const failures: string[] = [];
      for (let s = 0; s < 40; s++) {
        const seed = hashSeed(s, 4242);
        const m = new Match(data);
        m.startLevel(lv.id, seed, s);
        expect(m.shake()).toBe(true);
        m.released();
        m.settled();
        const ref = referenceShelf(lv, m.set.books, cfg, seed);
        let bad = false;
        ref.forEach((row, t) =>
          row.forEach((b: Item, i) => {
            const r = place(m, b.id, t, i);
            if (r.kind !== 'placed' || r.tier !== t || r.index !== i) bad = true;
          }),
        );
        const r = m.done();
        const direct = evalLevel(lv, ref, cfg).stars;
        if (bad || r.kind !== 'finished' || r.stars !== 3 || direct !== 3) failures.push(`seed#${s}: ${bad ? 'drop ' : ''}${JSON.stringify(r)} ref=${direct}`);
      }
      expect(failures).toEqual([]);
    });
  }
});

describe('Match: подсказка при захвате', () => {
  const refSlot = (m: Match, id: number) => {
    const ref = referenceShelf(levels.find((l) => l.id === m.level)!, m.set.books, cfg, m.setSeed);
    for (let t = 0; t < ref.length; t++) {
      const i = ref[t]!.findIndex((it) => it.id === id);
      if (i >= 0) return { itemId: id, tier: t, index: i };
    }
    return null;
  };
  const books = (m: Match) => m.trayIds.filter((id) => m.set.books.some((b) => b.id === id));

  it('без награды метки нет', () => {
    const m = sorting(8, 2);
    expect(m.grab(books(m)[0]!)).toBe(true);
    expect(m.hintMark()).toBeNull();
  });
  it('захват: метка на слоте эталона этой книги, пока книга в руке; отпустил — гаснет', () => {
    const m = sorting(8, 2);
    m.hint();
    const id = books(m)[3]!;
    expect(m.grab(id)).toBe(true);
    expect(m.hintMark()).toEqual(refSlot(m, id));
    expect(m.hintChargesLeft()).toBe(cfg.hint.charges - 1);
    m.drop(0, 0);
    expect(m.hintMark()).toBeNull();
  });
  it('метку получают первые charges взятых книг, следующая — без метки', () => {
    const m = sorting(8, 2);
    m.hint();
    const ids = books(m).slice(0, cfg.hint.charges + 1);
    ids.forEach((id, k) => {
      expect(m.grab(id)).toBe(true);
      if (k < cfg.hint.charges) expect(m.hintMark(), `книга ${k}`).toEqual(refSlot(m, id));
      else expect(m.hintMark(), 'сверх зарядов').toBeNull();
      m.cancel();
    });
    expect(m.hintChargesLeft()).toBe(0);
  });
  it('возврат в лоток заряд не возвращает; та же книга снова — метка бесплатно', () => {
    const m = sorting(8, 2);
    m.hint();
    const id = books(m)[0]!;
    m.grab(id);
    m.cancel();
    expect(m.hintMark()).toBeNull();
    expect(m.hintChargesLeft()).toBe(cfg.hint.charges - 1);
    expect(m.trayIds).toContain(id);
    m.grab(id);
    expect(m.hintMark()).toEqual(refSlot(m, id));
    expect(m.hintChargesLeft()).toBe(cfg.hint.charges - 1);
  });
  it('помеченная книга с яруса: метка снова, заряд не тратится', () => {
    const m = sorting(8, 2);
    m.hint();
    const id = books(m)[0]!;
    m.grab(id);
    m.drop(0, 0);
    m.grab(id);
    expect(m.hintMark()).toEqual(refSlot(m, id));
    expect(m.hintChargesLeft()).toBe(cfg.hint.charges - 1);
  });
  it('мелочь не из эталона: метки нет, заряд цел', () => {
    const m = sorting(15, 3);
    const t = m.trayIds.find((id) => m.set.trinkets.some((x) => x.id === id));
    if (t === undefined) return;
    m.hint();
    m.grab(t);
    expect(m.hintMark()).toBeNull();
    expect(m.hintChargesLeft()).toBe(cfg.hint.charges);
  });
  it('«Ещё раз» и «Заново» (again) снимают заряды и метку', () => {
    const m = sorting(8, 2);
    m.hint();
    m.grab(books(m)[0]!);
    m.again();
    expect(m.hintMark()).toBeNull();
    expect(m.hintChargesLeft()).toBe(0);
    expect(m.hintUsed).toBe(false);
  });
  it('новый уровень снимает заряды', () => {
    const m = sorting(8, 2);
    m.hint();
    m.startLevel(9, 1, 1);
    expect(m.hintChargesLeft()).toBe(0);
  });
  it('«Ещё встряска»: оставшиеся заряды сохраняются, помеченные книги забыты', () => {
    const m = sorting(8, 2);
    m.hint();
    m.grab(books(m)[0]!);
    m.cancel();
    expect(m.reshake(777)).toBe(true);
    expect(m.hintChargesLeft()).toBe(cfg.hint.charges - 1);
    expect(m.hintMark()).toBeNull();
    m.released();
    m.settled();
    const id = books(m)[0]!;
    m.grab(id);
    expect(m.hintMark()).toEqual(refSlot(m, id));
    expect(m.hintChargesLeft()).toBe(cfg.hint.charges - 2);
  });
});
