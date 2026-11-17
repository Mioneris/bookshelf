// Звук кучи по столкновениям (spec «Звук»): событие контакта → слот или тишина. Чистая функция состояния:
// без Rapier, без движка звука, время и случайность приходят аргументами. Все числа — config.json → audio.

export type HeapKind = 'book_thud' | 'book_knock';

export interface HeapAudioConfig {
  knock_min_mps: number;
  thud_min_mps: number;
  full_gain_mps: number;
  gain_min: number;
  gain_jitter: number;
  pitch_jitter: number;
  max_voices: { book_thud: number; book_knock: number; total: number };
  min_gap_ms: { book_thud: number; book_knock: number };
  body_gap_ms: number;
}

export interface HeapContact {
  body: number;
  /** относительная скорость по нормали, м/с */
  speedMps: number;
  /** время события, мс (монотонное) */
  t: number;
}

export interface HeapPlay {
  kind: HeapKind;
  /** имя слота из config.audio.sfx: book_thud_1…3 / book_knock_1…3 */
  slot: string;
  /** 0..1 */
  gain: number;
  /** множитель скорости воспроизведения около 1 */
  rate: number;
}

const VARIANTS = 3;

/** Очередь голосов кучи: пороги, вариант из трёх не равный предыдущему, громкость, лимиты и интервалы. */
export class HeapVoices {
  private readonly active: { kind: HeapKind; endsAt: number }[] = [];
  private readonly lastKind: Record<HeapKind, number> = { book_thud: -Infinity, book_knock: -Infinity };
  private readonly lastVariant: Record<HeapKind, number> = { book_thud: -1, book_knock: -1 };
  private readonly lastBody = new Map<number, number>();

  /**
   * @param rnd равномерное [0,1): порядок обращений — вариант, громкость, высота (детерминированно)
   * @param durationMs длительность слота (из декодированного файла): когда голос освобождается
   */
  constructor(
    private readonly cfg: HeapAudioConfig,
    private readonly rnd: () => number,
    private readonly durationMs: (slot: string) => number,
  ) {}

  handle(e: HeapContact): HeapPlay | null {
    const c = this.cfg;
    if (!(e.speedMps >= c.knock_min_mps)) return null;
    const kind: HeapKind = e.speedMps >= c.thud_min_mps ? 'book_thud' : 'book_knock';
    // голоса, отзвучавшие к этому моменту, освобождаются
    for (let i = this.active.length - 1; i >= 0; i--) if (this.active[i]!.endsAt <= e.t) this.active.splice(i, 1);
    if (e.t - this.lastKind[kind] < c.min_gap_ms[kind]) return null;
    const bodyAt = this.lastBody.get(e.body);
    if (bodyAt !== undefined && e.t - bodyAt < c.body_gap_ms) return null;
    if (this.active.length >= c.max_voices.total) return null;
    if (this.active.filter((v) => v.kind === kind).length >= c.max_voices[kind]) return null;

    // вариант: случайный из трёх, не равный предыдущему этого вида
    let v = Math.min(VARIANTS - 1, Math.floor(this.rnd() * VARIANTS));
    if (v === this.lastVariant[kind]) v = (v + 1 + Math.min(VARIANTS - 2, Math.floor(this.rnd() * (VARIANTS - 1)))) % VARIANTS;
    const slot = `${kind}_${v + 1}`;
    const base = c.gain_min + (1 - c.gain_min) * Math.min(1, e.speedMps / c.full_gain_mps);
    const gain = Math.max(0, Math.min(1, base + (this.rnd() * 2 - 1) * c.gain_jitter));
    const rate = 1 + (this.rnd() * 2 - 1) * c.pitch_jitter;

    this.lastKind[kind] = e.t;
    this.lastVariant[kind] = v;
    this.lastBody.set(e.body, e.t);
    this.active.push({ kind, endsAt: e.t + this.durationMs(slot) / rate });
    return { kind, slot, gain, rate };
  }

  /** Новая встряска или уровень: память интервалов сбрасывается. */
  reset(): void {
    this.active.length = 0;
    this.lastBody.clear();
    this.lastKind.book_thud = this.lastKind.book_knock = -Infinity;
  }
}
