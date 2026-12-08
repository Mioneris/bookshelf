// Показ цели на чипе (spec «Уют на чипе»): только показ, оценка и звёзды считаются от сырой оценки.
import type { GoalCfg } from './types';

export interface GoalGauge {
  /** заполнение шкалы 0..1; процент на чипе — round(value · 100) */
  value: number;
  /** засечки звёзд на шкале, доли 0..1 */
  notches: number[];
}

/**
 * color и height — как есть. cozy — доля от порога ★★★ уровня: min(1, cozy / stars[2].cozy),
 * засечки — пороги звёзд, делённые на тот же порог (последняя — 1).
 */
export function goalGauge(id: GoalCfg['id'], score: number, stars: readonly Record<string, number>[]): GoalGauge {
  const thresholds = stars.map((s) => s[id]).filter((v): v is number => v !== undefined);
  const top = thresholds[thresholds.length - 1];
  if (id !== 'cozy' || top === undefined || top <= 0) return { value: score, notches: thresholds };
  return { value: Math.min(1, score / top), notches: thresholds.map((v) => v / top) };
}
