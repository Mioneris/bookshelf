export type PauseReason = 'platform' | 'ad' | 'hidden';

/** Причины паузы складываются; игра просыпается, когда их не осталось. */
export class PauseGate {
  private readonly reasons = new Set<PauseReason>();
  private readonly subs = new Set<(paused: boolean) => void>();

  get paused(): boolean {
    return this.reasons.size > 0;
  }
  has(r: PauseReason): boolean {
    return this.reasons.has(r);
  }
  set(r: PauseReason, on: boolean): void {
    const before = this.paused;
    if (on) this.reasons.add(r);
    else this.reasons.delete(r);
    if (before !== this.paused) for (const cb of [...this.subs]) cb(this.paused);
  }
  onChange(cb: (paused: boolean) => void): () => void {
    this.subs.add(cb);
    return () => this.subs.delete(cb);
  }
}
