// Ход переезда ящика в ландшафте (Ф2з): когда он начинается, когда открывается ввод, что делает поворот.
// Чистая логика над временем; сцены, физики и DOM нет. Числа — config.json (tray.slide, shake.fall_ms, tray.freeze_ms), style.json (slide).
import { SlideMachine, type SlideDir } from '../layout/slide';
import type { Orientation, SlideData } from '../layout/layout';

export interface SlideRules {
  /** config.json → tray.slide */
  trigger: 'fall_ms' | 'sleep';
  delay_ms: number;
  /** config.json → shake.fall_ms */
  fall_ms: number;
}

/**
 * Начало переезда вперёд, мс часов встряски. fall_ms — в shake.fall_ms + delay_ms; sleep — когда куча уснула
 * (или сработал tray.freeze_ms: settledAtMs выставляется и им) + delay_ms. null — пока не известно.
 */
export function slideStartMs(r: SlideRules, settledAtMs: number | null): number | null {
  if (r.trigger === 'fall_ms') return r.fall_ms + r.delay_ms;
  return settledAtMs === null ? null : settledAtMs + r.delay_ms;
}

/** Ввод в лоток открывается в max(shake.fall_ms, начало переезда + forward_ms); в портрете — в fall_ms. */
export function inputOpenMs(r: SlideRules, forwardMs: number, landscape: boolean, settledAtMs: number | null): number | null {
  if (!landscape) return r.fall_ms;
  const s = slideStartMs(r, settledAtMs);
  return s === null ? null : Math.max(r.fall_ms, s + forwardMs);
}

export type FlowPhase = 'idle' | 'reversing' | 'shaking';

/** Кадр не длиннее: как у физики (Math.min(ms, 100) в game.ts). */
const MAX_FRAME_MS = 100;

/**
 * Ведёт переезд: «Встряхнуть» в ландшафте → обратный переезд → встряска; в fall_ms — переезд вперёд;
 * поворот окна в середине доигрывает переезд мгновенно (spec «Переезд ящика в ландшафте»).
 * Часы встряски ведёт сам по кадрам (на паузе кадры не идут), как физика.
 */
export class SlideFlow {
  readonly machine: SlideMachine;
  private phase: FlowPhase = 'idle';
  /** переезд вперёд в этой встряске уже начат (в портрете — пропущен) */
  private forwardDone = false;
  private clockMs = 0;
  private settledAtMs: number | null = null;

  constructor(
    private readonly rules: SlideRules,
    data: Pick<SlideData, 'forward_ms' | 'reverse_ms'>,
  ) {
    this.machine = new SlideMachine(data);
  }

  get t(): number {
    return this.machine.t;
  }
  get moving(): boolean {
    return this.machine.moving;
  }
  get direction(): SlideDir | null {
    return this.machine.dir;
  }
  /** идёт обратный переезд перед встряской: новые встряски и нажатия игнорируются */
  get reversing(): boolean {
    return this.phase === 'reversing';
  }
  get busy(): boolean {
    return this.phase !== 'idle';
  }

  /** Уровень открыт, «Ещё раз», «Заново», «Вернуть в лоток»: сразу «работа», переезда нет. */
  reset(): void {
    this.phase = 'idle';
    this.forwardDone = false;
    this.machine.jump(1);
  }

  /**
   * «Встряхнуть». Ландшафт и ящик не на «встряске» — сначала обратный переезд ('deferred'), встряска начнётся из tick;
   * иначе встряска начинается сразу ('now'). Во время обратного переезда и встряски — 'ignored'.
   */
  requestShake(landscape: boolean): 'now' | 'deferred' | 'ignored' {
    if (this.phase !== 'idle') return 'ignored';
    if (landscape && this.machine.t > 0) {
      this.phase = 'reversing';
      this.machine.begin('reverse');
      return 'deferred';
    }
    this.beginShakeState(landscape);
    return 'now';
  }

  private beginShakeState(landscape: boolean): void {
    this.phase = 'shaking';
    this.forwardDone = false;
    this.clockMs = 0;
    this.settledAtMs = null;
    if (landscape) this.machine.jump(0);
  }

  /** Куча осела: встряска считается законченной, когда переезд вперёд уже начат (или не нужен — портрет). */
  endShake(landscape: boolean): void {
    if (this.phase === 'shaking' && (this.forwardDone || !landscape)) this.phase = 'idle';
  }

  /**
   * Кадр. frameMs — реальные мс кадра (0 на паузе), settled — куча уснула.
   * Возвращает true в кадре, когда обратный переезд кончился и встряска должна начаться.
   */
  tick(frameMs: number, landscape: boolean, settled: boolean): boolean {
    const ms = Math.min(frameMs, MAX_FRAME_MS);
    if (this.machine.advance(ms) && this.phase === 'reversing') {
      this.beginShakeState(landscape);
      return true;
    }
    if (this.phase === 'shaking') {
      this.clockMs += ms;
      if (settled && this.settledAtMs === null) this.settledAtMs = this.clockMs;
      if (!this.forwardDone) {
        const s = slideStartMs(this.rules, this.settledAtMs);
        if (s !== null && this.clockMs >= s) {
          this.forwardDone = true;
          if (landscape) this.machine.begin('forward');
          else this.machine.jump(1);
        }
      }
    }
    return false;
  }

  /** Ящик на месте для ввода: в портрете всегда; в ландшафте — не идёт встряска или переезд вперёд закончен. */
  inputOpen(landscape: boolean): boolean {
    if (!landscape) return true;
    if (this.machine.moving) return false;
    return this.phase === 'idle' ? this.machine.t >= 1 : this.forwardDone && this.machine.t >= 1;
  }

  /**
   * Поворот окна. В ландшафт: до начала переезда вперёд — «встряска», после — сразу «работа»; вне встряски — «работа».
   * Из ландшафта: переезд в середине мгновенно доигрывается до конца своего направления.
   * Возвращает true, если при этом обратный переезд кончился и встряска должна начаться.
   */
  rotate(to: Orientation): boolean {
    if (to === 'landscape') {
      if (this.phase === 'shaking' && !this.forwardDone) this.machine.jump(0);
      else if (this.phase !== 'reversing') this.machine.jump(1);
      return false;
    }
    if (!this.machine.moving) return false;
    const rev = this.machine.dir === 'reverse';
    this.machine.jump(rev ? 0 : 1);
    if (rev && this.phase === 'reversing') {
      this.beginShakeState(false);
      return true;
    }
    return false;
  }
}
