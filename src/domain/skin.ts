import type { LevelCfg } from './types';

/** Тема вида уровня: theme_families[семья][(n − 1) mod 2], n — номер уровня внутри своей семьи. */
export function skin(level: number, levels: Pick<LevelCfg, 'id' | 'theme'>[], families: Record<string, string[]>): string {
  const lv = levels.find((l) => l.id === level);
  if (!lv) throw new Error(`Нет уровня ${level}`);
  const list = families[lv.theme];
  if (!list) throw new Error(`Нет семьи тем ${lv.theme}`);
  const n = levels.filter((l) => l.theme === lv.theme && l.id <= lv.id).length;
  return list[(n - 1) % list.length]!;
}
