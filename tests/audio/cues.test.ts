import { describe, expect, it } from 'vitest';
import { config } from '../../src/data/config';
import { style } from '../../src/data/style';
import { mulberry32 } from '../../src/domain/rng';
import { CUE_BED, CUE_DUST, CUE_FINALE, CUE_PLACE, CUE_REFUSE, SoundCues, finaleChimeAtMs } from '../../src/audio/cues';
import { HeapVoices } from '../../src/audio/heapVoices';

const A = config.audio;
const F = style.motion.finale;
const make = (seed = 1, dur = 300): { cues: SoundCues; heap: HeapVoices } => {
  const heap = new HeapVoices(A, mulberry32(seed), () => dur);
  return { cues: new SoundCues(A, heap), heap };
};

describe('отклик на постановку (audio.place_sound)', () => {
  it('слот из трёх book_knock_N из config.audio.sfx, громкость place_gain', () => {
    const { cues } = make();
    const p = cues.resolve(CUE_PLACE, 0)!;
    expect(p.slot).toMatch(new RegExp(`^${A.place_sound}_[123]$`));
    expect(A.sfx).toContain(p.slot);
    expect(p.gain).toBe(A.place_gain);
    expect(p.slot).not.toBe('book_snap');
  });

  it('вариант не равен предыдущему (500 постановок)', () => {
    const { cues } = make(5, 10);
    let prev = '';
    let t = 0;
    for (let i = 0; i < 500; i++) {
      t += A.min_gap_ms.book_knock + 1;
      const p = cues.resolve(CUE_PLACE, t)!;
      expect(p.slot).not.toBe(prev);
      prev = p.slot;
    }
  });

  it('лимит min_gap_ms слота: чаще — тишина; общий lastVariant с кучей', () => {
    const { cues, heap } = make();
    expect(cues.resolve(CUE_PLACE, 1000)).not.toBeNull();
    expect(cues.resolve(CUE_PLACE, 1000 + A.min_gap_ms.book_knock - 1)).toBeNull();
    expect(cues.resolve(CUE_PLACE, 1000 + A.min_gap_ms.book_knock)).not.toBeNull();
    // стук кучи сразу после постановки упирается в тот же интервал слота
    expect(heap.handle({ body: 1, speedMps: A.knock_min_mps, t: 1000 + A.min_gap_ms.book_knock + 1 })).toBeNull();
  });

  it('общий лимит голосов total: при полной очереди отклик молчит', () => {
    const heap = new HeapVoices(A, mulberry32(3), () => 100000);
    const cues = new SoundCues(A, heap);
    let t = 0;
    let played = 0;
    for (let i = 0; i < 30; i++) {
      t += A.min_gap_ms.book_thud + 1;
      if (heap.handle({ body: i, speedMps: A.thud_min_mps, t })) played++;
      if (cues.resolve(CUE_PLACE, t)) played++;
    }
    expect(played).toBeLessThanOrEqual(A.max_voices.total);
  });

  it('place_sound не из куч-видов — тишина, без падения', () => {
    const heap = new HeapVoices(A, mulberry32(1), () => 300);
    expect(new SoundCues({ ...A, place_sound: 'nope' }, heap).resolve(CUE_PLACE, 0)).toBeNull();
  });
});

describe('финал (finale_glow)', () => {
  it('громкость finale_gain, слот finale_glow из audio.sfx', () => {
    const p = make().cues.resolve(CUE_FINALE, 0)!;
    expect(p).toMatchObject({ slot: 'finale_glow', gain: A.finale_gain });
    expect(A.sfx).toContain(p.slot);
  });

  it('не чаще min_gap_ms.finale_glow', () => {
    const { cues } = make();
    expect(cues.resolve(CUE_FINALE, 5000)).not.toBeNull();
    expect(cues.resolve(CUE_FINALE, 5000 + A.min_gap_ms.finale_glow - 1)).toBeNull();
    expect(cues.resolve(CUE_FINALE, 5000 + A.min_gap_ms.finale_glow)).not.toBeNull();
  });

  it('прочие имена идут в слот как есть, громкость 1', () => {
    expect(make().cues.resolve('ui_click', 0)).toEqual({ slot: 'ui_click', gain: 1, rate: 1 });
  });

  it('последовательность событий для 1, 2, 3 звёзд: колокольчики только на ★★★, со стартом блик-волны', () => {
    const seq = (stars: number): string[] => {
      const ev: { at: number; name: string }[] = [];
      for (let n = 1; n <= stars; n++) ev.push({ at: F.stars_from_ms + (n - 1) * F.stars_step_ms, name: `star_${n}` });
      const chime = finaleChimeAtMs(stars, F.wave_delay_ms);
      if (chime !== null) ev.push({ at: chime, name: CUE_FINALE });
      return ev.sort((a, b) => a.at - b.at).map((e) => e.name);
    };
    expect(seq(1)).toEqual(['star_1']);
    expect(seq(2)).toEqual(['star_1', 'star_2']);
    expect(seq(3)).toEqual([CUE_FINALE, 'star_1', 'star_2', 'star_3']);
    expect(finaleChimeAtMs(3, F.wave_delay_ms)).toBe(F.wave_delay_ms);
    expect(finaleChimeAtMs(0, F.wave_delay_ms)).toBeNull();
  });

  describe('встряска: пыль и фон кучи (правка Ф3г)', () => {
    it('на одну встряску — один шорох пыли и один фон; громкость и слот из config', () => {
      const { cues } = make();
      const play = (t: number): string[] => [CUE_DUST, CUE_BED].map((n) => cues.resolve(n, t)).filter((p) => p !== null).map((p) => `${p!.slot}:${p!.gain}`);
      expect(play(0)).toEqual([`${A.dust_sound}:${A.dust_gain}`, `heap_bed:${A.bed_gain}`]);
    });
    it('«Ещё встряска» после конца фона звучит заново; раньше — фон один (max_voices 1)', () => {
      const heap = new HeapVoices(A, mulberry32(1), () => A.min_gap_ms.heap_bed);
      const cues = new SoundCues(A, heap);
      expect(cues.resolve(CUE_BED, 0)).not.toBeNull();
      expect(cues.resolve(CUE_BED, 500)).toBeNull();
      expect(cues.resolve(CUE_BED, A.min_gap_ms.heap_bed)).not.toBeNull();
    });
    it('пыль не чаще min_gap_ms.dust_puff', () => {
      const { cues } = make(1, 50);
      expect(cues.resolve(CUE_DUST, 0)).not.toBeNull();
      expect(cues.resolve(CUE_DUST, A.min_gap_ms.dust_puff - 1)).toBeNull();
      expect(cues.resolve(CUE_DUST, A.min_gap_ms.dust_puff)).not.toBeNull();
    });
  });

  describe('отказ «Готово» (Ф3к, audio.refuse_sound)', () => {
    it('слот и усиление из config; слот есть в audio.sfx', () => {
      const p = make().cues.resolve(CUE_REFUSE, 0)!;
      expect(p.slot).toBe(A.refuse_sound);
      expect(p.gain).toBe(A.refuse_gain);
      expect(A.sfx).toContain(A.refuse_sound);
    });
    it('повтор в пределах min_gap_ms.button_refuse молчит, после зазора играет', () => {
      const { cues } = make(1, 50);
      expect(cues.resolve(CUE_REFUSE, 0)).not.toBeNull();
      expect(cues.resolve(CUE_REFUSE, A.min_gap_ms.button_refuse - 1)).toBeNull();
      expect(cues.resolve(CUE_REFUSE, A.min_gap_ms.button_refuse)).not.toBeNull();
    });
    it('один голос: пока звучит, второй не стартует', () => {
      const { cues } = make(1, 5000);
      expect(cues.resolve(CUE_REFUSE, 0)).not.toBeNull();
      expect(cues.resolve(CUE_REFUSE, A.min_gap_ms.button_refuse)).toBeNull();
    });
  });
});
