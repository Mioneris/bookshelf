import type { AnalyticsData, AnalyticsPort } from './ports';

export interface LimitedAnalyticsOptions {
  /** отправка в платформу (Bridge analytics.send); ошибки глотаются */
  transport: (name: string, data?: AnalyticsData) => void;
  /** analytics.maxEventsPerMin */
  maxEventsPerMin: number;
  /** false — не слать (localhost) */
  enabled: boolean;
  now: () => number;
}

/** Предел событий в минуту (скользящее окно 60 с), ошибки глотаются, на localhost не шлёт. */
export class LimitedAnalytics implements AnalyticsPort {
  private readonly stamps: number[] = [];
  dropped = 0;
  constructor(private readonly o: LimitedAnalyticsOptions) {}

  send(name: string, data?: AnalyticsData): void {
    if (!this.o.enabled) return;
    const t = this.o.now();
    while (this.stamps.length && t - this.stamps[0]! >= 60000) this.stamps.shift();
    if (this.stamps.length >= this.o.maxEventsPerMin) {
      this.dropped++;
      return;
    }
    this.stamps.push(t);
    try {
      this.o.transport(name, data);
    } catch {
      /* аналитика не роняет игру */
    }
  }
}
