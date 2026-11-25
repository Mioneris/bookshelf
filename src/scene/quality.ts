// Профили качества и автоснижение (Г7). Чистая логика без three — тестируется.
// Числа профилей — style.json → render3d.profiles; ниже только политика автоснижения.

import { config } from '../data/config';

export type ProfileName = 'full' | 'lite' | 'off';
export const PROFILE_ORDER: ProfileName[] = ['full', 'lite', 'off'];

// Порог Г7 — «ниже этого среднего к/с профиль уходит на ступень вниз дважды подряд». Числа — config.json → quality.* (v9);
// значения предварительные, подтверждаются замером на телефоне (Ф3е).
export const QUALITY = {
  /** средний к/с в окне ниже этого — плохое окно */
  fpsThreshold: config.quality.fps_threshold,
  /** прогрев: компиляция шейдеров, загрузка; PLATFORM.md §13 — 5–10 с */
  warmupMs: config.quality.warmup_ms,
  /** окно усреднения к/с */
  windowMs: config.quality.window_ms,
  /** сколько плохих окон подряд нужно для шага вниз */
  badWindowsInRow: config.quality.bad_windows,
} as const;

/**
 * Автоснижение: после прогрева окна по windowMs; средний к/с ниже порога дважды подряд — шаг вниз
 * (full → lite → off), обратно не поднимается.
 */
export class QualityGovernor {
  profile: ProfileName;
  private t = 0;
  private winStart = 0;
  private winFrames = 0;
  private bad = 0;
  /** ступени вниз, сделанные автоматом */
  readonly log: { atMs: number; from: ProfileName; to: ProfileName; fps: number }[] = [];

  constructor(start: ProfileName = 'full', private readonly cfg = QUALITY) {
    this.profile = start;
  }

  /** Вручную (панель замеров): сбрасывает окно, чтобы автомат не спорил. */
  setProfile(p: ProfileName): void {
    this.profile = p;
    this.winStart = this.t;
    this.winFrames = 0;
    this.bad = 0;
  }

  /** Новый профиль, если автомат сделал шаг вниз; иначе null. dtMs — время кадра. */
  frame(dtMs: number): ProfileName | null {
    this.t += dtMs;
    if (this.t < this.cfg.warmupMs) {
      this.winStart = this.t;
      this.winFrames = 0;
      return null;
    }
    this.winFrames++;
    const span = this.t - this.winStart;
    if (span < this.cfg.windowMs) return null;
    const fps = (this.winFrames * 1000) / span;
    this.winStart = this.t;
    this.winFrames = 0;
    this.bad = fps < this.cfg.fpsThreshold ? this.bad + 1 : 0;
    if (this.bad >= this.cfg.badWindowsInRow) {
      this.bad = 0;
      const i = PROFILE_ORDER.indexOf(this.profile);
      if (i < PROFILE_ORDER.length - 1) {
        const to = PROFILE_ORDER[i + 1]!;
        this.log.push({ atMs: this.t, from: this.profile, to, fps });
        this.profile = to;
        return to;
      }
    }
    return null;
  }
}
