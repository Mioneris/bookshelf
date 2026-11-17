import { describe, expect, it } from 'vitest';
import type { Phase } from '../../src/domain/match';
import { rewardButtons } from '../../src/domain/rewardButtons';

const base = { supported: true, phase: 'sorting' as Phase, handHeld: false, hintUsed: false, reshakeUsed: false };

describe('кнопки наград на экране игры', () => {
  it('до встряски обе видны, но неактивны', () => {
    expect(rewardButtons({ ...base, phase: 'ready' })).toEqual({ hint: { active: false }, reshake: { active: false } });
    for (const phase of ['shaking', 'falling'] as Phase[]) expect(rewardButtons({ ...base, phase })).toEqual({ hint: { active: false }, reshake: { active: false } });
  });
  it('после встряски обе активны, пока предмета нет в руке', () => {
    expect(rewardButtons(base)).toEqual({ hint: { active: true }, reshake: { active: true } });
    expect(rewardButtons({ ...base, handHeld: true })).toEqual({ hint: { active: false }, reshake: { active: false } });
  });
  it('взятая награда исчезает, соседняя остаётся на своём месте', () => {
    expect(rewardButtons({ ...base, hintUsed: true })).toEqual({ hint: null, reshake: { active: true } });
    expect(rewardButtons({ ...base, reshakeUsed: true })).toEqual({ hint: { active: true }, reshake: null });
    expect(rewardButtons({ ...base, hintUsed: true, reshakeUsed: true })).toEqual({ hint: null, reshake: null });
  });
  it('после «Готово» и без поддержки rewarded кнопок нет', () => {
    expect(rewardButtons({ ...base, phase: 'finished' })).toEqual({ hint: null, reshake: null });
    expect(rewardButtons({ ...base, supported: false })).toEqual({ hint: null, reshake: null });
  });
});
