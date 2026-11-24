import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requestReward } from '../../src/app/rewards';
import { PauseGate } from '../../src/platform/pauseGate';
import { config } from '../../src/data/config';
import { AdFlow } from '../../src/platform/adFlow';
import { FakeAdsTransport } from '../../src/platform/fakes';
import type { AnalyticsData } from '../../src/platform/ports';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const flush = async (): Promise<void> => void (await vi.advanceTimersByTimeAsync(0));

function setup() {
  const transport = new FakeAdsTransport();
  const ads = new AdFlow({ transport, lateRewardMs: 3000, noEventMs: config.ads.noEventMs, openMs: config.ads.openMs, skipFirstResultOfSession: false, log: () => undefined });
  const pause = new PauseGate();
  const sent: [string, AnalyticsData | undefined][] = [];
  const analytics = { send: (n: string, d?: AnalyticsData) => void sent.push([n, d]) };
  return { transport, ads, pause, sent, deps: { ads, pause, analytics } };
}

describe('награда за рекламу (requestReward)', () => {
  it('watched: награда после rewarded, аналитика offer и done', async () => {
    const s = setup();
    const p = requestReward(s.deps, 'hint');
    await flush();
    s.transport.rewarded('opened');
    s.transport.rewarded('rewarded');
    s.transport.rewarded('closed');
    expect(await p).toBe(true);
    expect(s.sent.map((x) => x[0])).toEqual(['rewarded_offer', 'rewarded_done']);
    expect(s.sent[0]![1]).toEqual({ kind: 'hint' });
  });

  it('закрытие без награды, отказ, unavailable, error — ничего не выдают', async () => {
    for (const run of [
      (t: FakeAdsTransport) => (t.rewarded('opened'), t.rewarded('closed')),
      (t: FakeAdsTransport) => t.rewarded('failed'),
      () => undefined, // нет событий 2 с → unavailable
    ]) {
      const s = setup();
      const p = requestReward(s.deps, 'reshake');
      await flush();
      run(s.transport);
      await vi.advanceTimersByTimeAsync(5000);
      expect(await p).toBe(false);
      expect(s.sent.map((x) => x[0])).toEqual(['rewarded_offer']);
    }
  });

  it('rewarded не принимается, пока окно не открыто (до opened)', async () => {
    const s = setup();
    const p = requestReward(s.deps, 'hint');
    await flush();
    s.transport.rewarded('rewarded'); // чужая или лишняя
    await vi.advanceTimersByTimeAsync(5000);
    expect(await p).toBe(false);
  });

  it('поздний rewarded после closed в окне lateRewardMs засчитывается', async () => {
    const s = setup();
    const p = requestReward(s.deps, 'double_chance');
    await flush();
    s.transport.rewarded('opened');
    s.transport.rewarded('closed');
    await vi.advanceTimersByTimeAsync(1500);
    s.transport.rewarded('rewarded');
    expect(await p).toBe(true);
  });

  it('поздний rewarded позже окна не засчитывается', async () => {
    const s = setup();
    const p = requestReward(s.deps, 'hint');
    await flush();
    s.transport.rewarded('opened');
    s.transport.rewarded('closed');
    await vi.advanceTimersByTimeAsync(3100);
    s.transport.rewarded('rewarded');
    expect(await p).toBe(false);
  });

  it('награда применяется, когда сцена снова активна', async () => {
    const s = setup();
    s.pause.set('platform', true);
    let done = false;
    const p = requestReward(s.deps, 'hint').then((v) => ((done = true), v));
    await flush();
    s.transport.rewarded('opened');
    s.transport.rewarded('rewarded');
    s.transport.rewarded('closed');
    await flush();
    expect(done).toBe(false);
    s.pause.set('platform', false);
    expect(await p).toBe(true);
  });

  it('второй показ при открытом первом не запускается', async () => {
    const s = setup();
    void requestReward(s.deps, 'hint');
    await flush();
    expect(await requestReward(s.deps, 'reshake')).toBe(false);
    expect(s.transport.shown).toEqual(['rewarded:hint']);
  });
});
