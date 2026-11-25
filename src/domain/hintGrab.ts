// Подсказка при захвате (spec «Подсказка», решено Ильясом 25.11.2026): после награды слоты не светятся;
// следующие `charges` книг, которые игрок берёт, показывают свой слот эталона, пока книга в руке.
// Чистые функции над состоянием; Match хранит его, сцена только рисует метку.
import type { HintSlot } from './arrange';

export interface HintGrabState {
  /** сколько книг ещё может получить метку */
  readonly left: number;
  /** книги, уже получившие метку (повторный захват такой книги метку показывает бесплатно) */
  readonly marked: ReadonlySet<number>;
}

/** Награда взята: заряды выданы, меток ещё нет. */
export function armHint(charges: number): HintGrabState {
  return { left: charges, marked: new Set() };
}

/**
 * Игрок взял книгу. `slot` — её слот в эталоне (null — книги нет в эталоне, например мелочь: метки нет, заряд не тратится).
 * Метка — если книга уже помечена или остался заряд; новая помеченная книга тратит заряд.
 */
export function grabWithHint(s: HintGrabState, itemId: number, slot: HintSlot | null): { state: HintGrabState; mark: HintSlot | null } {
  if (!slot) return { state: s, mark: null };
  if (s.marked.has(itemId)) return { state: s, mark: slot };
  if (s.left <= 0) return { state: s, mark: null };
  return { state: { left: s.left - 1, marked: new Set([...s.marked, itemId]) }, mark: slot };
}

/** «Ещё встряска»: набор новый, помеченные книги забыты, оставшиеся заряды сохраняются. */
export function hintAfterReshake(s: HintGrabState): HintGrabState {
  return { left: s.left, marked: new Set() };
}
