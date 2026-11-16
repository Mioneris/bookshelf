/** 300 мс после закрытия экрана или рекламы тапы гасятся (2.1.4). Время — аргументом, часы не внутри. */
export class InputGuard {
  private until = 0;
  constructor(private readonly guardMs: number = 300) {}
  arm(nowMs: number): void {
    this.until = nowMs + this.guardMs;
  }
  blocked(nowMs: number): boolean {
    return nowMs < this.until;
  }
}
