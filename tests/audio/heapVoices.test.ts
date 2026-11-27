import { describe, expect, it } from 'vitest';
import { config } from '../../src/data/config';
import { mulberry32 } from '../../src/domain/rng';
import { HeapVoices, type HeapContact } from '../../src/audio/heapVoices';

const A = config.audio;
const make = (seed = 1, dur = 300): HeapVoices => new HeapVoices(A, mulberry32(seed), () => dur);
const ev = (body: number, speedMps: number, t: number): HeapContact => ({ body, speedMps, t });

describe('звук кучи: очередь голосов', () => {
  it('ниже knock_min — тишина; между порогами — knock; от thud_min — thud', () => {
    const v = make();
    expect(v.handle(ev(1, A.knock_min_mps - 0.01, 0))).toBeNull();
    expect(v.handle(ev(2, A.knock_min_mps, 0))?.kind).toBe('book_knock');
    expect(v.handle(ev(3, A.thud_min_mps - 0.01, 1000))?.kind).toBe('book_knock');
    expect(v.handle(ev(4, A.thud_min_mps, 2000))?.kind).toBe('book_thud');
  });

  it('слот — из шести имён config.audio.sfx', () => {
    const v = make();
    const p = v.handle(ev(1, 3, 0))!;
    expect(A.sfx).toContain(p.slot);
  });

  it('вариант из трёх не равен предыдущему того же вида (1000 ударов)', () => {
    const v = make(7, 10);
    let prev = '';
    let t = 0;
    for (let i = 0; i < 1000; i++) {
      t += A.min_gap_ms.book_thud + 1;
      const p = v.handle(ev(i, 3, t))!;
      expect(p.slot).not.toBe(prev);
      prev = p.slot;
    }
  });

  it('громкость: от gain_min до 1 по full_gain_mps, джиттер в пределах; не выше 1', () => {
    for (let seed = 1; seed < 50; seed++) {
      const v = make(seed);
      const quiet = v.handle(ev(1, A.thud_min_mps, 0))!;
      const loud = v.handle(ev(2, A.full_gain_mps * 3, 1000))!;
      const base = A.gain_min + (1 - A.gain_min) * (A.thud_min_mps / A.full_gain_mps);
      expect(Math.abs(quiet.gain - base)).toBeLessThanOrEqual(A.gain_jitter + 1e-9);
      expect(loud.gain).toBeGreaterThanOrEqual(1 - A.gain_jitter);
      expect(loud.gain).toBeLessThanOrEqual(1);
      expect(Math.abs(loud.rate - 1)).toBeLessThanOrEqual(A.pitch_jitter + 1e-9);
    }
  });

  it('min_gap_ms по виду: второй удар того же вида раньше интервала отбрасывается, другого вида — нет', () => {
    const v = make();
    expect(v.handle(ev(1, 3, 0))).not.toBeNull();
    expect(v.handle(ev(2, 3, A.min_gap_ms.book_thud - 1))).toBeNull();
    expect(v.handle(ev(3, 3, A.min_gap_ms.book_thud))).not.toBeNull();
    expect(v.handle(ev(4, A.knock_min_mps + 0.1, A.min_gap_ms.book_thud))?.kind).toBe('book_knock');
  });

  it('body_gap_ms: одно тело не звучит чаще', () => {
    const v = make();
    expect(v.handle(ev(5, 3, 0))).not.toBeNull();
    const t = A.min_gap_ms.book_thud + 1;
    expect(t).toBeLessThan(A.body_gap_ms);
    expect(v.handle(ev(5, 3, t))).toBeNull();
    expect(v.handle(ev(6, 3, t))).not.toBeNull();
    expect(v.handle(ev(5, 3, A.body_gap_ms + A.min_gap_ms.book_thud + 5))).not.toBeNull();
  });

  it('лимиты голосов: book_thud, book_knock и total не превышаются; лишнее отбрасывается', () => {
    const v = new HeapVoices({ ...A, min_gap_ms: { ...A.min_gap_ms, book_thud: 0, book_knock: 0 }, body_gap_ms: 0 }, mulberry32(3), () => 10_000);
    let thuds = 0;
    for (let i = 0; i < 20; i++) if (v.handle(ev(i, 3, i))) thuds++;
    expect(thuds).toBe(A.max_voices.book_thud);
    let knocks = 0;
    for (let i = 0; i < 20; i++) if (v.handle(ev(100 + i, A.knock_min_mps + 0.1, 30 + i))) knocks++;
    expect(knocks).toBe(Math.min(A.max_voices.book_knock, A.max_voices.total - A.max_voices.book_thud));
    expect(thuds + knocks).toBeLessThanOrEqual(A.max_voices.total);
  });

  it('отзвучавшие голоса освобождаются', () => {
    const v = new HeapVoices({ ...A, min_gap_ms: { ...A.min_gap_ms, book_thud: 0, book_knock: 0 }, body_gap_ms: 0 }, mulberry32(3), () => 100);
    for (let i = 0; i < A.max_voices.book_thud; i++) expect(v.handle(ev(i, 3, i))).not.toBeNull();
    expect(v.handle(ev(50, 3, 10))).toBeNull();
    expect(v.handle(ev(51, 3, 500))).not.toBeNull();
  });

  it('детерминирован: тот же ряд событий и зерно дают те же ответы', () => {
    const run = (): (string | null)[] => {
      const v = make(11);
      const out: (string | null)[] = [];
      for (let i = 0; i < 200; i++) {
        const p = v.handle(ev(i % 17, 0.2 + ((i * 37) % 50) / 10, i * 40));
        out.push(p ? `${p.slot}:${p.gain.toFixed(4)}:${p.rate.toFixed(4)}` : null);
      }
      return out;
    };
    expect(run()).toEqual(run());
  });

  describe('мелочи: item_drop (правка Ф3г)', () => {
    const item = (body: number, speedMps: number, t: number): HeapContact => ({ body, speedMps, isItem: true, t });
    it('мелочь → слот item_drop, книга → прежние слои', () => {
      const v = make();
      expect(v.handle(item(1, 3, 0))).toMatchObject({ kind: 'item_drop', slot: 'item_drop' });
      expect(v.handle(ev(2, 3, 1000))?.kind).toBe('book_thud');
      expect(v.handle(ev(3, 1, 2000))?.kind).toBe('book_knock');
    });
    it('мелочь на ударах любой силы не звучит книжными слоями; ниже knock_min — тишина', () => {
      const v = make(2);
      for (let i = 0; i < 30; i++) {
        const p = v.handle(item(i, A.knock_min_mps + (i % 6), i * 500));
        if (p) expect(p.slot).toBe('item_drop');
      }
      expect(v.handle(item(99, A.knock_min_mps - 0.01, 99_999))).toBeNull();
    });
    it('громкость: item_drop_gain × кривая скорости книг (с джиттером)', () => {
      for (let seed = 1; seed < 40; seed++) {
        const v = make(seed);
        const loud = v.handle(item(1, A.full_gain_mps * 2, 0))!;
        const base = 1 * A.item_drop_gain;
        expect(loud.gain).toBeLessThanOrEqual(A.item_drop_gain + 1e-9);
        expect(loud.gain).toBeGreaterThanOrEqual((1 - A.gain_jitter) * base - 1e-9);
        const quiet = v.handle(item(2, A.knock_min_mps, 1000))!;
        const qb = (A.gain_min + (1 - A.gain_min) * (A.knock_min_mps / A.full_gain_mps)) * A.item_drop_gain;
        expect(Math.abs(quiet.gain - qb)).toBeLessThanOrEqual(A.gain_jitter * A.item_drop_gain + 1e-9);
      }
    });
    it('лимиты слота: min_gap_ms.item_drop, max_voices.item_drop, общий total', () => {
      const v = make(3, 10_000);
      expect(v.handle(item(1, 3, 0))).not.toBeNull();
      expect(v.handle(item(2, 3, A.min_gap_ms.item_drop - 1))).toBeNull();
      let n = 1;
      for (let i = 0; i < 20; i++) if (v.handle(item(10 + i, 3, (i + 1) * (A.min_gap_ms.item_drop + 1)))) n++;
      expect(n).toBe(A.max_voices.item_drop);
    });
    it('мелочь не мешает лимитам книжных слоёв', () => {
      const v = new HeapVoices({ ...A, body_gap_ms: 0 }, mulberry32(4), () => 10_000);
      for (let i = 0; i < 6; i++) v.handle(item(i, 3, i * 500));
      expect(v.handle(ev(50, 3, 4000))?.kind).toBe('book_thud');
    });
  });

  describe('слоты без вариантов: пыль и фон кучи (single)', () => {
    it('слот = имя файла из audio.sfx, громкость как передана', () => {
      const v = make();
      const p = v.single('dust_puff', 0.27, 0)!;
      expect(p).toMatchObject({ slot: 'dust_puff', gain: 0.27, rate: 1 });
      expect(A.sfx).toContain(p.slot);
    });
    it('min_gap_ms и max_voices слота; max_voices 0 — слот выключен', () => {
      const v = make(1, 10_000);
      expect(v.single('heap_bed', 0.12, 0)).not.toBeNull();
      expect(v.single('heap_bed', 0.12, A.min_gap_ms.heap_bed + 1)).toBeNull(); // голос ещё звучит, max_voices 1
      const off = new HeapVoices({ ...A, max_voices: { ...A.max_voices, dust_puff: 0 } }, mulberry32(1), () => 10);
      expect(off.single('dust_puff', 0.27, 0)).toBeNull();
      const w = make(1, 10);
      expect(w.single('dust_puff', 0.27, 0)).not.toBeNull();
      expect(w.single('dust_puff', 0.27, A.min_gap_ms.dust_puff - 1)).toBeNull();
      expect(w.single('dust_puff', 0.27, A.min_gap_ms.dust_puff)).not.toBeNull();
    });
  });
});
