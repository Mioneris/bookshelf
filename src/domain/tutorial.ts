// Баннеры целей (spec «Обучение через игру»): ур. 2–5 — новая цель разовым баннером, ур. 6 — «один оттенок — один ярус».
// Допущение: что именно нового на ур. 2 и 3 в spec не названо — безопасные значения (обратный порядок цветов, два яруса), TODO(gate), вопрос в штаб.
export interface GoalBanner {
  /** ключ в `seenGoals` сейва */
  key: string;
  /** ключ строки в locales/** */
  text: string;
  /** модель иконки цели */
  icon: 'icon_goal_color' | 'icon_goal_height' | 'icon_goal_cozy';
}

export const GOAL_BANNERS: Record<number, GoalBanner> = {
  2: { key: 'color_desc', text: 'goal.color_desc', icon: 'icon_goal_color' },
  3: { key: 'tiers', text: 'goal.tiers', icon: 'icon_goal_height' },
  4: { key: 'height', text: 'goal.height', icon: 'icon_goal_height' },
  5: { key: 'cozy', text: 'goal.cozy', icon: 'icon_goal_cozy' },
  6: { key: 'shade_tier', text: 'goal.shade_tier', icon: 'icon_goal_color' },
};

/** Баннер уровня, если он ещё не показывался. */
export function bannerFor(level: number, seen: readonly string[]): GoalBanner | null {
  const b = GOAL_BANNERS[level];
  return b && !seen.includes(b.key) ? b : null;
}
