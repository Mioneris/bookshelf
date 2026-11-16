export type SilenceReason = 'player' | 'platform' | 'ad' | 'hidden';

/** Одно место для тишины: mute игрока, звук платформы, реклама, скрытая вкладка. Звук играет при пустом наборе причин. */
export class VolumeController {
  private readonly reasons = new Set<SilenceReason>();
  private last: boolean | null = null;

  constructor(private readonly sink: (silent: boolean) => void) {}

  get silent(): boolean {
    return this.reasons.size > 0;
  }
  has(r: SilenceReason): boolean {
    return this.reasons.has(r);
  }
  set(r: SilenceReason, on: boolean): void {
    if (on) this.reasons.add(r);
    else this.reasons.delete(r);
    this.apply();
  }
  /** Применить текущее состояние (после создания звуковой системы). */
  apply(): void {
    if (this.last !== this.silent) {
      this.last = this.silent;
      this.sink(this.silent);
    }
  }
}
