// Тряска телефона (spec «Начало уровня и встряска»): пик ускорения без гравитации ≥ shake.accel_ms2
// `peaks` раз за `window_ms`, затем пауза `cooldown_ms`. Детектор — чистый класс (время и отсчёты аргументами).
export interface ShakeParams {
  accel_ms2: number;
  peaks: number;
  window_ms: number;
  cooldown_ms: number;
}

export class ShakeDetector {
  private readonly peaks: number[] = [];
  private above = false;
  private coolUntil = -Infinity;
  constructor(private readonly p: ShakeParams) {}

  /** Один отсчёт датчика: величина ускорения без гравитации (м/с²). true — тряска засчитана. */
  feed(tMs: number, magnitude: number): boolean {
    if (tMs < this.coolUntil) {
      this.above = magnitude >= this.p.accel_ms2;
      return false;
    }
    const up = magnitude >= this.p.accel_ms2;
    if (up && !this.above) this.peaks.push(tMs); // фронт: новый пик
    this.above = up;
    while (this.peaks.length && tMs - this.peaks[0]! > this.p.window_ms) this.peaks.shift();
    if (this.peaks.length >= this.p.peaks) {
      this.peaks.length = 0;
      this.coolUntil = tMs + this.p.cooldown_ms;
      return true;
    }
    return false;
  }

  reset(): void {
    this.peaks.length = 0;
    this.above = false;
  }
}

type MotionCtor = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Магнитуда ускорения без гравитации; запасной путь — с гравитацией минус g (датчик без «чистого» ускорения). */
export function motionMagnitude(e: Pick<DeviceMotionEvent, 'acceleration' | 'accelerationIncludingGravity'>): number | null {
  const a = e.acceleration;
  if (a && a.x !== null && a.y !== null && a.z !== null) return Math.hypot(a.x, a.y, a.z);
  const g = e.accelerationIncludingGravity;
  if (g && g.x !== null && g.y !== null && g.z !== null) return Math.abs(Math.hypot(g.x, g.y, g.z) - 9.81);
  return null;
}

/**
 * Датчик тряски. На iOS разрешение запрашивается только из касания (`requestFromGesture` в обработчике кнопки).
 * Нет датчика или отказ — остаётся кнопка, ничего не ломается.
 */
export class MotionShake {
  private readonly det: ShakeDetector;
  private attached = false;
  enabled = true;
  constructor(params: ShakeParams, private readonly onShake: () => void) {
    this.det = new ShakeDetector(params);
  }

  get supported(): boolean {
    return typeof DeviceMotionEvent !== 'undefined';
  }

  private attach(): void {
    if (this.attached || !this.supported) return;
    this.attached = true;
    window.addEventListener('devicemotion', (e) => {
      if (!this.enabled) return;
      const m = motionMagnitude(e);
      if (m !== null && this.det.feed(performance.now(), m)) this.onShake();
    });
  }

  /** Вызывать синхронно из pointerup кнопки «Встряхнуть». Android и десктоп: слушатель просто вешается. */
  async requestFromGesture(): Promise<boolean> {
    if (!this.supported) return false;
    const ctor = DeviceMotionEvent as MotionCtor;
    try {
      if (typeof ctor.requestPermission === 'function') {
        if ((await ctor.requestPermission()) !== 'granted') return false;
      }
    } catch {
      return false;
    }
    this.attach();
    return true;
  }

  /** Начало уровня: на Android разрешение не нужно, слушаем сразу; на iOS слушатель встанет после requestFromGesture. */
  startPassive(): void {
    const ctor = typeof DeviceMotionEvent !== 'undefined' ? (DeviceMotionEvent as MotionCtor) : null;
    if (ctor && typeof ctor.requestPermission !== 'function') this.attach();
  }
}
