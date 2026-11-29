// Звук кучи по столкновениям (spec «Звук»): событие контакта → слот или тишина. Чистая функция состояния:
// без Rapier, без движка звука, время и случайность приходят аргументами. Все числа — config.json → audio.

export type HeapKind = 'book_thud' | 'book_knock';
/** Слоты вторых очереди без вариантов: один файл на слот, имя слота = имя файла. */
export type SingleKind = 'dust_puff' | 'item_drop' | 'heap_bed' | 'button_refuse';
type AnyKind = HeapKind | SingleKind;

export interface HeapAudioConfig {
  knock_min_mps: number;
  thud_min_mps: number;
  full_gain_mps: number;
  gain_min: number;
  gain_jitter: number;
  pitch_jitter: number;
  max_voices: { book_thud: number; book_knock: number; dust_puff: number; item_drop: number; heap_bed: number; total: number; /** нет в config: отказ — один голос */ button_refuse?: number };
  min_gap_ms: { book_thud: number; book_knock: number; dust_puff: number; item_drop: number; heap_bed: number; button_refuse: number };
  body_gap_ms: number;
  /** громкость падения мелочи × кривая скорости книг */
  item_drop_gain: number;
}

export interface HeapContact {
  body: number;
  /** относительная скорость по нормали, м/с */
  speedMps: number;
  /** тело — мелочь (свеча, кружка…): играет item_drop вместо книжных слоёв */
  isItem?: boolean;
  /** время события, мс (монотонное) */
  t: number;
}

export interface HeapPlay {
  kind: AnyKind;
  /** имя слота из config.audio.sfx: book_thud_1…3 / book_knock_1…3 / item_drop */
  slot: string;
  /** 0..1 */
  gain: number;
  /** множитель скорости воспроизведения около 1 */
  rate: number;
}

const VARIANTS = 3;

/** Очередь голосов кучи: пороги, вариант из трёх не равный предыдущему, громкость, лимиты и интервалы. */
export class HeapVoices {
  private readonly active: { kind: AnyKind; endsAt: number }[] = [];
  private readonly lastKind: Record<AnyKind, number> = { book_thud: -Infinity, book_knock: -Infinity, dust_puff: -Infinity, item_drop: -Infinity, heap_bed: -Infinity, button_refuse: -Infinity };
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
    const kind: AnyKind = e.isItem ? 'item_drop' : e.speedMps >= c.thud_min_mps ? 'book_thud' : 'book_knock';
    this.release(e.t);
    if (e.t - this.lastKind[kind] < c.min_gap_ms[kind]) return null;
    const bodyAt = this.lastBody.get(e.body);
    if (bodyAt !== undefined && e.t - bodyAt < c.body_gap_ms) return null;
    if (this.active.length >= c.max_voices.total) return null;
    if (this.active.filter((v) => v.kind === kind).length >= c.max_voices[kind]) return null;

    const slot = kind === 'item_drop' ? kind : this.pickSlot(kind);
    const base = c.gain_min + (1 - c.gain_min) * Math.min(1, e.speedMps / c.full_gain_mps);
    const jittered = Math.max(0, Math.min(1, base + (this.rnd() * 2 - 1) * c.gain_jitter));
    const gain = kind === 'item_drop' ? jittered * c.item_drop_gain : jittered;
    const rate = 1 + (this.rnd() * 2 - 1) * c.pitch_jitter;

    this.lastBody.set(e.body, e.t);
    this.take(kind, slot, e.t, rate);
    return { kind, slot, gain, rate };
  }

  /**
   * Отклик на постановку (audio.place_sound): слот того же вида, что у кучи, — тот же вариант «не равен предыдущему»,
   * тот же min_gap_ms слота, max_voices и общий total. Громкость — gain как есть (sfx_gain накладывает движок), высота 1.
   */
  place(kind: HeapKind, gain: number, t: number): HeapPlay | null {
    const c = this.cfg;
    this.release(t);
    if (t - this.lastKind[kind] < c.min_gap_ms[kind]) return null;
    if (this.active.length >= c.max_voices.total) return null;
    if (this.active.filter((v) => v.kind === kind).length >= c.max_voices[kind]) return null;
    const slot = this.pickSlot(kind);
    this.take(kind, slot, t, 1);
    return { kind, slot, gain: Math.max(0, Math.min(1, gain)), rate: 1 };
  }

  /**
   * Слот без вариантов (пыль на рывок, сыпучий фон кучи): min_gap_ms слота, max_voices слота (0 — слот выключен) и общий total.
   * Громкость — gain как есть (sfx_gain накладывает движок), высота 1.
   */
  single(kind: SingleKind, gain: number, t: number): HeapPlay | null {
    const c = this.cfg;
    this.release(t);
    const maxVoices = c.max_voices[kind] ?? 1;
    if (maxVoices <= 0) return null;
    if (t - this.lastKind[kind] < c.min_gap_ms[kind]) return null;
    if (this.active.length >= c.max_voices.total) return null;
    if (this.active.filter((v) => v.kind === kind).length >= maxVoices) return null;
    this.take(kind, kind, t, 1);
    return { kind, slot: kind, gain: Math.max(0, Math.min(1, gain)), rate: 1 };
  }

  private release(t: number): void {
    // голоса, отзвучавшие к этому моменту, освобождаются
    for (let i = this.active.length - 1; i >= 0; i--) if (this.active[i]!.endsAt <= t) this.active.splice(i, 1);
  }

  /** вариант: случайный из трёх, не равный предыдущему этого вида */
  private pickSlot(kind: HeapKind): string {
    let v = Math.min(VARIANTS - 1, Math.floor(this.rnd() * VARIANTS));
    if (v === this.lastVariant[kind]) v = (v + 1 + Math.min(VARIANTS - 2, Math.floor(this.rnd() * (VARIANTS - 1)))) % VARIANTS;
    this.lastVariant[kind] = v;
    return `${kind}_${v + 1}`;
  }

  private take(kind: AnyKind, slot: string, t: number, rate: number): void {
    this.lastKind[kind] = t;
    this.active.push({ kind, endsAt: t + this.durationMs(slot) / rate });
  }
}
