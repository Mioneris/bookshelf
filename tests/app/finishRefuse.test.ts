// Ф3ж (Ф3е-6): «Готово» при < 1★ — звук отказа, плашка и подсветка целей; фаза остаётся sorting, правила не меняются
import { describe, expect, it } from 'vitest';
import { Play } from '../../src/app/play';
import { CUE_REFUSE } from '../../src/audio/cues';
import { config } from '../../src/data/config';

type Priv = { press(b: string): void; hudState(): { banner: string | null }; bannerUntil: number; highlight: Set<string>; clockMs: number };

function make() {
  const cues: string[] = [];
  const deps = {
    analytics: { send: () => undefined }, platform: { levelStarted: () => undefined, levelCompleted: () => undefined }, ads: {}, guard: {},
    pause: { paused: false }, now: () => 0, isMuted: () => false,
    events: { cue: (n: string) => void cues.push(n), finished: () => undefined },
  };
  const play = new Play({} as never, deps as never);
  return { play, cues, priv: play as unknown as Priv };
}

describe('«Готово» при < 1★', () => {
  it('0★: плашка near_banner_ms есть, звук отказа вместо ui_click, фаза sorting', () => {
    const { play, cues, priv } = make();
    play.match.startLevel(1, 1, 1);
    (play.match as unknown as { phase: string }).phase = 'sorting';
    play.match.done = () => ({ kind: 'almost', stars: 0, missing: ['color'] }); // как в стенде: цели не набраны
    priv.press('primary');
    expect(cues).toEqual([CUE_REFUSE]);
    expect(priv.hudState().banner).not.toBeNull();
    priv.clockMs += config.ui.near_banner_ms - 1;
    expect(priv.hudState().banner).not.toBeNull();
    priv.clockMs += 2;
    expect(priv.hudState().banner).toBeNull();
    expect(priv.highlight.size).toBeGreaterThan(0);
    expect(play.match.phase).toBe('sorting');
  });

  it('автозавершение (byButton = false): отказ молчит, плашка есть', () => {
    const { play, cues, priv } = make();
    play.match.startLevel(1, 1, 1);
    (play.match as unknown as { phase: string }).phase = 'sorting';
    play.match.done = () => ({ kind: 'almost', stars: 0, missing: ['color'] });
    (play as unknown as { finish(b: boolean): void }).finish(false);
    expect(cues).toEqual([]);
    expect(priv.hudState().banner).not.toBeNull();
  });
});
