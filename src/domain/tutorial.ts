// Баннеры целей (spec «Обучение через игру», «Цель словами и примером»): ур. 2–5 — новая цель разовым баннером, ур. 6 — «один оттенок — один ярус»;
// на ур. 1 (рука обучения), 7 и 12 баннера нет. Пример мини-корешками — layout/goalExample.ts.
export interface GoalBanner {
  /** ключ в `seenGoals` сейва */
  key: string;
  /** ключ строки в locales/** (подпись ≤ 3 слов рядом с примером цели) */
  text: string;
}

export const GOAL_BANNERS: Record<number, GoalBanner> = {
  2: { key: 'color_desc', text: 'goal.color_desc' },
  3: { key: 'tiers', text: 'goal.tiers' },
  4: { key: 'height', text: 'goal.height' },
  5: { key: 'cozy', text: 'goal.cozy' },
  6: { key: 'shade_tier', text: 'goal.shade_tier' },
};

/** Баннер уровня, если он ещё не показывался. */
export function bannerFor(level: number, seen: readonly string[]): GoalBanner | null {
  const b = GOAL_BANNERS[level];
  return b && !seen.includes(b.key) ? b : null;
}
