// События звука второй очереди (spec «Звук», «Вторая очередь»): имя события игры → слот, громкость, высота или тишина.
// Чистая логика: без движка звука, время приходит аргументом. Все числа — config.json → audio.

import type { HeapKind, HeapVoices, SingleKind } from './heapVoices';

export interface CuePlay {
  slot: string;
  /** 0..1 (sfx_gain накладывает движок) */
  gain: number;
  rate: number;
}

/** Имена событий, которые игра передаёт звуку вместо имени файла. */
export const CUE_PLACE = 'place';
export const CUE_FINALE = 'finale_glow';
/** Рывок встряски: шорох пыли (audio.dust_sound). */
export const CUE_DUST = 'dust';
/** Отказ «Готово» до первой звезды (audio.refuse_sound). */
export const CUE_REFUSE = 'refuse';
/** Сыпучий фон кучи на старте падения (heap_bed). */
export const CUE_BED = 'heap_bed';

export interface CueConfig {
  /** слот отклика на постановку без номера: book_knock */
  place_sound: string;
  place_gain: number;
  finale_gain: number;
  /** слот пыли: dust_puff */
  dust_sound: string;
  dust_gain: number;
  bed_gain: number;
  /** слот отказа «Готово»: button_refuse */
  refuse_sound: string;
  refuse_gain: number;
  min_gap_ms: { finale_glow: number };
}

const HEAP_KINDS: readonly string[] = ['book_thud', 'book_knock'];

/** Отклик на постановку и финал; остальные имена идут в слот как есть. */
export class SoundCues {
  private lastFinale = -Infinity;

  constructor(
    private readonly cfg: CueConfig,
    private readonly voices: HeapVoices,
  ) {}

  /** null — тишина (лимит интервала, голосов или общий total). */
  resolve(name: string, t: number): CuePlay | null {
    if (name === CUE_PLACE) {
      const kind = this.cfg.place_sound;
      if (!HEAP_KINDS.includes(kind)) return null;
      return this.voices.place(kind as HeapKind, this.cfg.place_gain, t);
    }
    if (name === CUE_DUST) return this.voices.single(this.cfg.dust_sound as SingleKind, this.cfg.dust_gain, t);
    if (name === CUE_REFUSE) return this.voices.single(this.cfg.refuse_sound as SingleKind, this.cfg.refuse_gain, t);
    if (name === CUE_BED) return this.voices.single('heap_bed', this.cfg.bed_gain, t);
    if (name === CUE_FINALE) {
      if (t - this.lastFinale < this.cfg.min_gap_ms.finale_glow) return null;
      this.lastFinale = t;
      return { slot: CUE_FINALE, gain: Math.max(0, Math.min(1, this.cfg.finale_gain)), rate: 1 };
    }
    return { slot: name, gain: 1, rate: 1 };
  }
}

/** Момент колокольчиков финала от старта финала, мс: ★★★ — со стартом блик-волны (motion.finale.wave_delay_ms); ★ и ★★ — null. */
export function finaleChimeAtMs(stars: number, wave_delay_ms: number): number | null {
  return stars >= 3 ? wave_delay_ms : null;
}
