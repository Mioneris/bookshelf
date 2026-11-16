// Расписание выпадения: по времени из style.json → motion.shake. Чистая функция (без Rapier и three).
export interface ShakeParams {
  release_from_ms: number;
  release_tier_step_ms: number;
  release_wave_ms: number;
  release_jitter_ms: number;
}

export interface ReleaseInput {
  id: number;
  tier: number;
  /** центр предмета по X от центра стеллажа, u */
  x: number;
}

export interface ReleaseEvent {
  id: number;
  /** время выпадения от начала встряски, мс */
  atMs: number;
  /** сторона волны: -1 — слева направо, 1 — справа налево (для толчка лампе) */
  side: -1 | 1;
}

/**
 * Выпадение волной вдоль полки, верхний ярус раньше (STYLE «Встряска и завал»); сторона волны случайная.
 * `half` — половина ширины ряда (u): по ней x нормируется в 0..1.
 */
export function releaseSchedule(items: ReleaseInput[], p: ShakeParams, rng: () => number, half = 180): ReleaseEvent[] {
  const side: -1 | 1 = rng() < 0.5 ? -1 : 1;
  return items
    .map((it) => {
      const frac = Math.min(1, Math.max(0, (it.x / half + 1) / 2));
      const along = side === -1 ? frac : 1 - frac;
      return { id: it.id, side, atMs: p.release_from_ms + it.tier * p.release_tier_step_ms + along * p.release_wave_ms + rng() * p.release_jitter_ms };
    })
    .sort((a, b) => a.atMs - b.atMs);
}
