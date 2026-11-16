import type { AnalyticsData } from './ports';

// TODO(gate): имена порогов `frames_over_*ms` и перечень по гайду телеметрии v1.1.2 — из PLATFORM §9; сверить при чтении гайда перед Р2.
const OVER_MS = [50, 100, 250, 500, 1000] as const;

export interface PerfSamplerOptions {
  targetFps: number;
  gameVersion: string;
}

/**
 * performance_sample (PLATFORM §9): считается только на активном видимом геймплее, счётчики окна, не накопленные.
 * frame(dtMs) вызывается только на активных кадрах; take() отдаёт образец и обнуляет окно.
 */
export class PerfSampler {
  private frames: number[] = [];
  private activeMs = 0;
  constructor(private readonly o: PerfSamplerOptions) {}

  frame(dtMs: number): void {
    if (!(dtMs > 0) || !Number.isFinite(dtMs)) return;
    this.frames.push(dtMs);
    this.activeMs += dtMs;
  }

  /** null — кадров нет (меню, пауза, скрыто). */
  take(): AnalyticsData | null {
    if (!this.frames.length) return null;
    const f = [...this.frames].sort((a, b) => a - b);
    const q = (p: number): number => f[Math.min(f.length - 1, Math.floor(f.length * p))]!;
    const fpsOf = (ms: number): number => 1000 / ms;
    const out: AnalyticsData = {
      target_fps: this.o.targetFps,
      window_ms: Math.round(this.activeMs),
      active_ms: Math.round(this.activeMs),
      frame_count: f.length,
      fps_avg: round1(fpsOf(this.activeMs / f.length)),
      fps_p10: round1(fpsOf(q(0.9))),
      frame_time_p50_ms: round1(q(0.5)),
      frame_time_p95_ms: round1(q(0.95)),
      frame_time_p99_ms: round1(q(0.99)),
      frame_time_max_ms: round1(f[f.length - 1]!),
      game_version: this.o.gameVersion,
    };
    for (const ms of OVER_MS) out[`frames_over_${ms}ms`] = f.filter((x) => x > ms).length;
    this.frames = [];
    this.activeMs = 0;
    return out;
  }
}

const round1 = (x: number): number => Math.round(x * 10) / 10;
