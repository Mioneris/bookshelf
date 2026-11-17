import type { Phase } from './match';

export interface RewardButtonsIn {
  /** платформа поддерживает rewarded */
  supported: boolean;
  phase: Phase;
  /** предмет в руке */
  handHeld: boolean;
  hintUsed: boolean;
  reshakeUsed: boolean;
}
export interface RewardButtonState {
  active: boolean;
}

/**
 * Кнопки наград на экране игры (spec «Монетизация», R-17). Места фиксированы: взятая награда исчезает (null).
 * Подсказка активна после встряски, пока предмета нет в руке и подсказка не взята; «ещё встряска» — после встряски
 * до «Готово», раз за попытку. Без поддержки rewarded и после «Готово» кнопок нет.
 */
export function rewardButtons(i: RewardButtonsIn): { hint: RewardButtonState | null; reshake: RewardButtonState | null } {
  if (!i.supported || i.phase === 'finished') return { hint: null, reshake: null };
  const active = i.phase === 'sorting' && !i.handHeld;
  return { hint: i.hintUsed ? null : { active }, reshake: i.reshakeUsed ? null : { active } };
}
