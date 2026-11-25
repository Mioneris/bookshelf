import { describe, expect, it } from 'vitest';
import { armHint, grabWithHint, hintAfterReshake } from '../../src/domain/hintGrab';

const slot = (id: number) => ({ itemId: id, tier: 0, index: id });

describe('hintGrab: заряды подсказки при захвате', () => {
  it('до награды зарядов нет, после — charges', () => {
    expect(armHint(5).left).toBe(5);
    expect(armHint(5).marked.size).toBe(0);
  });
  it('новая книга: метка и минус заряд; заряды вышли — без метки', () => {
    let s = armHint(2);
    const a = grabWithHint(s, 1, slot(1));
    expect(a.mark).toEqual(slot(1));
    s = a.state;
    const b = grabWithHint(s, 2, slot(2));
    expect(b.mark).toEqual(slot(2));
    s = b.state;
    expect(s.left).toBe(0);
    expect(grabWithHint(s, 3, slot(3)).mark).toBeNull();
  });
  it('помеченная книга снова: метка бесплатно', () => {
    const s1 = grabWithHint(armHint(1), 1, slot(1)).state;
    const r = grabWithHint(s1, 1, slot(1));
    expect(r.mark).toEqual(slot(1));
    expect(r.state.left).toBe(0);
  });
  it('нет слота в эталоне: без метки, заряд цел', () => {
    const r = grabWithHint(armHint(3), 9, null);
    expect(r.mark).toBeNull();
    expect(r.state.left).toBe(3);
  });
  it('не мутирует прежнее состояние', () => {
    const s = armHint(2);
    grabWithHint(s, 1, slot(1));
    expect(s.left).toBe(2);
    expect(s.marked.size).toBe(0);
  });
  it('после «Ещё встряски» помеченные забыты, заряды остаются', () => {
    const s = hintAfterReshake(grabWithHint(armHint(3), 1, slot(1)).state);
    expect(s.left).toBe(2);
    expect(s.marked.size).toBe(0);
  });
});
