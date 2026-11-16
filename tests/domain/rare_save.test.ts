import { describe, expect, it } from 'vitest';
import { cfg, familyKeys } from './helpers';
import { collectionComplete, editionIds, pickEdition, rareChance, rollRare } from '../../src/domain/rare';
import { SAVE_VERSION, migrate, newSave, parseSave, recordResult, serializeSave } from '../../src/domain/save';

const fresh = { owned: [] as string[], pity: 0 };
const some = { owned: ['wood_1'], pity: 0 };

describe('редкое', () => {
  it('★ шанса не даёт', () => expect(rareChance(1, some, false, cfg)).toBe(0));
  it('первый шанс гарантирован', () => expect(rareChance(2, fresh, false, cfg)).toBe(1));
  it('p по звёздам', () => {
    expect(rareChance(2, some, false, cfg)).toBeCloseTo(0.1);
    expect(rareChance(3, some, false, cfg)).toBeCloseTo(0.3);
  });
  it('pity растит шанс, двойной шанс умножает, потолок p_cap', () => {
    expect(rareChance(2, { owned: ['a'], pity: 3 }, false, cfg)).toBeCloseTo(0.4);
    expect(rareChance(3, some, true, cfg)).toBeCloseTo(0.6);
    expect(rareChance(3, { owned: ['a'], pity: 9 }, true, cfg)).toBe(cfg.rare.p_cap);
  });
  it('неудача: pity + 1, удача: издание и pity 0 (подставной генератор)', () => {
    const miss = rollRare(2, 'wood', familyKeys, some, false, () => 0.99, cfg);
    expect(miss.edition).toBeNull();
    expect(miss.collection).toEqual({ owned: ['wood_1'], pity: 1 });
    const hit = rollRare(2, 'wood', familyKeys, { owned: ['wood_1'], pity: 4 }, false, () => 0, cfg);
    expect(hit.edition).toBe('wood_2');
    expect(hit.collection).toEqual({ owned: ['wood_1', 'wood_2'], pity: 0 });
  });
  it('первый розыгрыш выпадает при любом генераторе', () => {
    expect(rollRare(2, 'kids', familyKeys, fresh, false, () => 0.9999, cfg).edition).toMatch(/^kids_/);
  });
  it('семья собрана — издание из другой; всё собрано — розыгрыша нет', () => {
    const wood = editionIds('wood', cfg);
    expect(pickEdition('wood', familyKeys, wood, () => 0, cfg)).toBe('study_1');
    const all = familyKeys.flatMap((f) => editionIds(f, cfg));
    expect(all).toHaveLength(12);
    expect(collectionComplete({ owned: all, pity: 0 }, familyKeys, cfg)).toBe(true);
    expect(rollRare(3, 'wood', familyKeys, { owned: all, pity: 2 }, false, () => 0, cfg).edition).toBeNull();
  });
  it('вход не меняется', () => {
    const c = { owned: ['wood_1'], pity: 2 };
    rollRare(3, 'wood', familyKeys, c, false, () => 0, cfg);
    expect(c).toEqual({ owned: ['wood_1'], pity: 2 });
  });
});

describe('сейв', () => {
  it('новый игрок', () => {
    const s = newSave();
    expect(s.schemaVersion).toBe(SAVE_VERSION);
    expect(s.progress.tutorialDone).toBe(false);
  });
  it('нет ключа, мусор и не-объект — новый игрок', () => {
    for (const raw of [null, undefined, '', '{oops', '[]', '5', 42]) expect(parseSave(raw)).toEqual(newSave());
  });
  it('круг сериализации', () => {
    const s = recordResult(newSave(), 3, 2);
    expect(parseSave(serializeSave(s))).toEqual(s);
  });
  it('лучший результат не падает', () => {
    expect(recordResult(recordResult(newSave(), 1, 3), 1, 1).progress.levels['1']).toEqual({ stars: 3 });
  });
  it('недостающие поля — по умолчанию, лишнее и кривое отбрасывается', () => {
    const s = parseSave('{"schemaVersion":1,"progress":{"levels":{"1":{"stars":9},"2":{"stars":2}}},"collection":{"owned":["a","a",5]}}');
    expect(s.progress.levels).toEqual({ '2': { stars: 2 } });
    expect(s.collection.owned).toEqual(['a']);
    expect(s.settings.muted).toBe(false);
  });
  it('миграция 1 → 2 на заглушке', () => {
    const mig = { 1: (d: Record<string, unknown>) => ({ ...d, settings: { muted: !!(d['mute']) } }) };
    const out = migrate({ schemaVersion: 1, mute: true }, mig, 2);
    expect(out).toMatchObject({ schemaVersion: 2, settings: { muted: true } });
    const s = parseSave('{"schemaVersion":1,"mute":true}', mig, 2);
    expect(s.schemaVersion).toBe(2);
    expect(s.settings.muted).toBe(true);
  });
  it('нет ступени миграции — новый игрок', () => {
    expect(parseSave('{"schemaVersion":1}', {}, 3)).toEqual({ ...newSave(), schemaVersion: 3 });
  });
});
