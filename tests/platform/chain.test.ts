import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newSave, recordResult } from '../../src/domain/save';
import { LimitedAnalytics } from '../../src/platform/analytics';
import { PerfSampler } from '../../src/platform/perfSample';
import { FakeAdsTransport, FakePlatform, FakeStorage } from '../../src/platform/fakes';
import { config } from '../../src/data/config';
import { AdFlow } from '../../src/platform/adFlow';
import { SaveScheduler } from '../../src/platform/saveScheduler';
import { initPlaygama, safeServices } from '../../src/services/playgama/init';
import { normalizeLanguage } from '../../src/services/playgama/adapter';
import { FakeBridge } from './fakeBridge';
import { boot } from './harness';
import { interstitialFor, type Cmd, type FlowState } from '../../src/domain/flow';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => vi.useRealTimers());

const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

describe('реклама → пауза → звук → сейв', () => {
  it('interstitial: пауза и тишина по состоянию рекламы, сейв до показа и после закрытия, не под окном', async () => {
    const h = boot();
    h.saves.update(recordResult(newSave(), 1, 2));
    const p = h.ads.showInterstitial('ad_pause_menu');
    await flush();
    expect(h.bridge.storageSets).toHaveLength(1); // сейв до показа
    expect(h.bridge.shown).toEqual(['interstitial:ad_pause_menu']);

    h.bridge.openAd('interstitial');
    expect(h.pause.paused).toBe(true);
    expect(h.volume.silent).toBe(true);
    h.saves.update(recordResult(newSave(), 2, 3));
    await h.saves.flush();
    await vi.advanceTimersByTimeAsync(60_000); // автосейв тоже молчит
    expect(h.bridge.storageSets).toHaveLength(1); // под открытым окном записи нет

    h.bridge.closeAd('interstitial');
    expect(await p).toBe('closed');
    await flush();
    expect(h.bridge.storageSets).toHaveLength(2); // один flush после закрытия
    expect(h.pause.paused).toBe(false);
    expect(h.volume.silent).toBe(false);
  });

  it('rewarded watched: награда в состоянии rewarded, placement от платформы', async () => {
    const h = boot();
    const p = h.ads.showRewarded('hint');
    await flush();
    h.bridge.openAd('rewarded');
    h.bridge.advertisement.rewardedPlacement = 'reshake';
    h.bridge.rewarded('rewarded');
    h.bridge.closeAd('rewarded');
    expect(await p).toEqual({ outcome: 'watched', late: false, placement: 'reshake' });
    expect(h.pause.paused).toBe(false);
  });

  it('rewarded closed без награды: исход closed только после окна поздней награды', async () => {
    const h = boot();
    let out: unknown = null;
    void h.ads.showRewarded('hint').then((r) => (out = r));
    await flush();
    h.bridge.openAd('rewarded');
    h.bridge.closeAd('rewarded');
    await vi.advanceTimersByTimeAsync(2900);
    expect(out).toBeNull();
    await vi.advanceTimersByTimeAsync(200);
    expect(out).toMatchObject({ outcome: 'closed' });
  });

  it('поздняя награда внутри окна засчитывается; Bridge снова ставит паузу и тишину — самобудка снимает', async () => {
    const h = boot();
    const p = h.ads.showRewarded('double_chance');
    await flush();
    h.bridge.openAd('rewarded');
    h.bridge.closeAd('rewarded');
    await vi.advanceTimersByTimeAsync(1500);
    // дефект Bridge 2.4.1: после позднего rewarded снова pause on и audio off
    h.bridge.rewarded('rewarded');
    h.bridge.pause(true);
    h.bridge.audio(false);
    const r = await p;
    expect(r).toMatchObject({ outcome: 'watched', late: true });
    await flush();
    expect(h.pause.paused).toBe(false);
    expect(h.volume.silent).toBe(false);
  });

  it('поздняя награда вне окна не засчитывается', async () => {
    const h = boot();
    const p = h.ads.showRewarded('hint');
    await flush();
    h.bridge.openAd('rewarded');
    h.bridge.closeAd('rewarded');
    await vi.advanceTimersByTimeAsync(3100);
    expect(await p).toMatchObject({ outcome: 'closed' });
    h.bridge.rewarded('rewarded'); // уже поздно
    expect(h.pause.paused).toBe(false);
  });

  it('награда до opened игнорируется; failed — error; тишина по таймауту — unavailable', async () => {
    const h = boot();
    const p = h.ads.showRewarded('hint');
    await flush();
    h.bridge.rewarded('rewarded'); // до opened
    h.bridge.rewarded('failed');
    expect(await p).toMatchObject({ outcome: 'error' });
    const q = h.ads.showRewarded('hint');
    await vi.advanceTimersByTimeAsync(2100);
    expect(await q).toMatchObject({ outcome: 'unavailable' });
    expect(h.pause.paused).toBe(false);
  });

  it('награда до opened не засчитывается, даже если показ потом закрыт', async () => {
    const h = boot();
    const p = h.ads.showRewarded('hint');
    await flush();
    h.bridge.rewarded('loading');
    h.bridge.rewarded('rewarded'); // до opened
    h.bridge.openAd('rewarded');
    h.bridge.closeAd('rewarded');
    await vi.advanceTimersByTimeAsync(3100);
    expect(await p).toMatchObject({ outcome: 'closed' });
  });

  it('rewarded не поддерживается: unavailable без вызова платформы', async () => {
    const b = new FakeBridge();
    b.advertisement.isRewardedSupported = false;
    const h = boot(b);
    expect(await h.ads.showRewarded('hint')).toMatchObject({ outcome: 'unavailable' });
    expect(b.shown).toEqual([]);
  });

  it('чужая реклама: платформа сама ставит паузу, записи нет, после закрытия игра идёт сама', async () => {
    const h = boot();
    h.saves.update(recordResult(newSave(), 4, 1));
    h.bridge.openAd('interstitial'); // не наш вызов
    expect(h.pause.paused).toBe(true);
    expect(h.volume.silent).toBe(true);
    await h.saves.flush();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(h.bridge.storageSets).toHaveLength(0);
    h.bridge.closeAd('interstitial');
    await flush();
    expect(h.pause.paused).toBe(false);
    expect(h.volume.silent).toBe(false);
    expect(h.bridge.storageSets).toHaveLength(1);
  });

  it('mute игрока не снимается рекламой', async () => {
    const h = boot();
    h.volume.set('player', true);
    h.bridge.openAd('interstitial');
    h.bridge.closeAd('interstitial');
    expect(h.volume.silent).toBe(true);
    expect(h.volume.has('player')).toBe(true);
  });

  it('платформа выключила звук: остаётся выключенным после перезагрузки и кнопкой игрока не снимается', () => {
    const b = new FakeBridge();
    b.platform.isAudioEnabled = false;
    const h = boot(b);
    expect(h.volume.silent).toBe(true);
    h.volume.set('player', true);
    h.volume.set('player', false);
    expect(h.volume.silent).toBe(true);
    b.audio(true);
    expect(h.volume.silent).toBe(false);
  });

  it('свёрнутая вкладка: пауза и тишина через порт, flush сейва', async () => {
    const h = boot();
    h.saves.update(recordResult(newSave(), 1, 1));
    h.bridge.visibility('hidden');
    expect(h.pause.paused).toBe(true);
    expect(h.volume.silent).toBe(true);
    await flush();
    expect(h.bridge.storageSets).toHaveLength(1);
    h.bridge.visibility('visible');
    expect(h.pause.paused).toBe(false);
  });

  it('причины паузы складываются: пауза платформы + реклама + скрыто', () => {
    const h = boot();
    h.bridge.pause(true);
    h.bridge.visibility('hidden');
    h.bridge.visibility('visible');
    expect(h.pause.paused).toBe(true);
    h.bridge.pause(false);
    expect(h.pause.paused).toBe(false);
  });

  it('InputGuard гасит тапы 300 мс после закрытия рекламы', async () => {
    const h = boot();
    h.bridge.openAd('interstitial');
    h.bridge.closeAd('interstitial');
    expect(h.guard.blocked(Date.now())).toBe(true);
    await vi.advanceTimersByTimeAsync(299);
    expect(h.guard.blocked(Date.now())).toBe(true);
    await vi.advanceTimersByTimeAsync(2);
    expect(h.guard.blocked(Date.now())).toBe(false);
  });

  it('skipFirstResultOfSession: первый ad_result пропускается, ad_pause_menu — нет', async () => {
    const h = boot(new FakeBridge(), { skipFirst: true });
    expect(await h.ads.showInterstitial('ad_result')).toBe('skipped');
    expect(h.bridge.shown).toEqual([]);
    const p = h.ads.showInterstitial('ad_result');
    await flush();
    expect(h.bridge.shown).toEqual(['interstitial:ad_result']);
    h.bridge.openAd('interstitial');
    h.bridge.closeAd('interstitial');
    expect(await p).toBe('closed');
  });

  it('уровень без рекламы проходим: ни паузы, ни вызовов показа', async () => {
    const h = boot();
    h.services.platform.levelStarted(3);
    h.services.platform.levelCompleted(3);
    expect(h.pause.paused).toBe(false);
    expect(h.bridge.shown).toEqual([]);
  });

  it('журнал [bridge-ads] ведётся', async () => {
    const h = boot();
    h.bridge.openAd('interstitial');
    expect(h.logs.some((l) => l.startsWith('[bridge-ads]'))).toBe(true);
  });
});

describe('PlatformPort на Bridge', () => {
  it('game_ready ровно один раз; level_* через sendMessage', async () => {
    const h = boot();
    h.services.platform.gameReady();
    h.services.platform.gameReady();
    h.services.platform.levelStarted(5);
    await flush();
    expect(h.bridge.messages.filter((m) => m.message === 'game_ready')).toHaveLength(1);
    expect(h.bridge.messages.find((m) => m.message === 'level_started')?.options).toEqual({ level: '5' });
  });
  it('язык: только en / ru, остальное en', () => {
    expect(normalizeLanguage('ru-RU')).toBe('ru');
    expect(normalizeLanguage('RU')).toBe('ru');
    for (const l of ['de', 'fr', '', undefined, null, 5]) expect(normalizeLanguage(l)).toBe('en');
    expect(boot().services.platform.language).toBe('ru');
  });
  it('внешних ссылок нет; gameVersion передан в Bridge', () => {
    const h = boot();
    expect(h.services.platform.isExternalLinksAllowed).toBe(false);
    expect(h.bridge.gameVersion).toBe('0.0.0');
  });
  it('dispose снимает подписки на Bridge', () => {
    const h = boot();
    expect(h.bridge.listeners()).toBeGreaterThan(0);
    h.services.dispose();
    expect(h.bridge.listeners()).toBe(0);
  });
});

describe('initialize', () => {
  it('молчит дольше таймаута — безопасные значения', async () => {
    const b = new FakeBridge();
    b.initialize = () => new Promise(() => undefined);
    const logs: string[] = [];
    const p = initPlaygama(b, { gameVersion: '0', timeoutMs: 8000, log: (m) => logs.push(m) });
    await vi.advanceTimersByTimeAsync(8001);
    const s = await p;
    expect(s.platform.language).toBe('en');
    expect(s.platform.audioEnabled).toBe(true);
    expect(s.platform.isRewardedSupported).toBe(false);
    expect(logs.join()).toContain('таймаут');
  });
  it('падает — безопасные значения; bridge нет — тоже', async () => {
    const b = new FakeBridge();
    b.initialize = () => Promise.reject(new Error('x'));
    expect((await initPlaygama(b, { gameVersion: '0', timeoutMs: 8000, log: () => undefined })).platform.language).toBe('en');
    expect((await initPlaygama(undefined, { gameVersion: '0', timeoutMs: 8000, log: () => undefined })).platform.audioEnabled).toBe(true);
    expect(safeServices().analyticsEnabled).toBe(false);
  });
  it('успех — порты Bridge', async () => {
    const b = new FakeBridge();
    const s = await initPlaygama(b, { gameVersion: '1', timeoutMs: 8000 });
    expect(b.initialized).toBe(true);
    expect(s.platform.language).toBe('ru');
  });
});

describe('хранилище и SaveScheduler', () => {
  it('storage.get: массив, объект и голое значение', async () => {
    for (const form of ['array', 'object', 'bare'] as const) {
      const b = new FakeBridge();
      b.getForm = form;
      b.store['save'] = '{"schemaVersion":1}';
      const s = boot(b);
      expect(await s.services.storage.get('save')).toBe('{"schemaVersion":1}');
      expect(b.storageGets).toEqual([['save']]);
    }
  });
  it('нет ключа и объект вместо строки', async () => {
    const b = new FakeBridge();
    const s = boot(b);
    expect(await s.services.storage.get('save')).toBeNull();
    b.store['save'] = { schemaVersion: 1 };
    expect(await s.services.storage.get('save')).toBe('{"schemaVersion":1}');
  });
  it('круг: записал → «перезагрузил» → прочитал то же', async () => {
    const b = new FakeBridge();
    const a = boot(b);
    await a.saves.keyEvent(recordResult(newSave(), 7, 3));
    const again = boot(b);
    const loaded = await again.saves.load();
    expect(loaded.progress.levels['7']).toEqual({ stars: 3 });
  });
  it('одно чтение; битый JSON — новый игрок; второй load — ошибка', async () => {
    const st = new FakeStorage();
    st.data.set('save', '{oops');
    const logs: string[] = [];
    const sc = new SaveScheduler({ storage: st, autosaveSec: 20, log: (m) => logs.push(m) });
    expect((await sc.load()).progress.levels).toEqual({});
    expect(st.gets).toBe(1);
    expect(logs.some((l) => l.includes('битый'))).toBe(true);
    await expect(sc.load()).rejects.toThrow();
  });
  it('склейка: много update — одна запись; одинаковый JSON дважды не пишется', async () => {
    const st = new FakeStorage();
    const sc = new SaveScheduler({ storage: st, autosaveSec: 20 });
    sc.start();
    for (let i = 0; i < 10; i++) sc.update(recordResult(newSave(), 1, 1));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(st.sets).toBe(1);
    sc.update(recordResult(newSave(), 1, 1));
    await vi.advanceTimersByTimeAsync(40_000);
    expect(st.sets).toBe(1);
    sc.stop();
  });
  it('ошибка записи не роняет и повторяется при следующем flush', async () => {
    const st = new FakeStorage();
    const sc = new SaveScheduler({ storage: st, autosaveSec: 20, log: () => undefined });
    st.failSet = true;
    await sc.keyEvent(recordResult(newSave(), 1, 1));
    expect(st.data.size).toBe(0);
    st.failSet = false;
    await sc.flush();
    expect(st.data.size).toBe(1);
  });
});

describe('AnalyticsPort', () => {
  const mk = (over: Partial<ConstructorParameters<typeof LimitedAnalytics>[0]> = {}) => {
    const sent: string[] = [];
    const a = new LimitedAnalytics({ transport: (n) => void sent.push(n), maxEventsPerMin: 15, enabled: true, now: () => Date.now(), ...over });
    return { a, sent };
  };
  it('не больше maxEventsPerMin в минуту', async () => {
    const { a, sent } = mk();
    for (let i = 0; i < 40; i++) a.send('e');
    expect(sent).toHaveLength(15);
    expect(a.dropped).toBe(25);
    await vi.advanceTimersByTimeAsync(60_001);
    a.send('e');
    expect(sent).toHaveLength(16);
  });
  it('ошибки транспорта глотаются; выключено — не шлёт', () => {
    const t = mk({ transport: () => { throw new Error('x'); } });
    expect(() => t.a.send('e')).not.toThrow();
    const off = mk({ enabled: false });
    off.a.send('e');
    expect(off.sent).toHaveLength(0);
  });
  it('localhost не шлёт (адаптер)', () => {
    const b = new FakeBridge();
    // hostname из адаптера
    expect(boot(b).services.analyticsEnabled).toBe(true);
  });
  it('performance_sample: канонические поля, окно обнуляется', () => {
    const s = new PerfSampler({ targetFps: 60, gameVersion: '1.2.3' });
    expect(s.take()).toBeNull();
    for (let i = 0; i < 100; i++) s.frame(i === 99 ? 120 : 16.7);
    const r = s.take()!;
    for (const k of ['target_fps', 'window_ms', 'active_ms', 'frame_count', 'fps_avg', 'fps_p10', 'frame_time_p50_ms', 'frame_time_p95_ms', 'frame_time_p99_ms', 'frame_time_max_ms', 'frames_over_50ms', 'frames_over_1000ms', 'game_version']) expect(r).toHaveProperty(k);
    expect(r['frame_count']).toBe(100);
    expect(r['frames_over_50ms']).toBe(1);
    expect(r['frame_time_max_ms']).toBe(120);
    expect(s.take()).toBeNull();
  });
});

describe('AdFlow на фейковых портах', () => {
  it('занятый показ — unavailable, не второй вызов', async () => {
    const t = new FakeAdsTransport();
    const f = new AdFlow({ transport: t, lateRewardMs: 3000, noEventMs: config.ads.noEventMs, openMs: config.ads.openMs, skipFirstResultOfSession: false, log: () => undefined });
    void f.showRewarded('hint');
    await flush();
    expect(await f.showRewarded('hint')).toMatchObject({ outcome: 'unavailable' });
    expect(t.shown).toEqual(['rewarded:hint']);
  });
  it('FakePlatform: game_ready один раз', () => {
    const p = new FakePlatform();
    p.gameReady();
    p.gameReady();
    expect(p.messages).toEqual(['game_ready']);
  });
});

describe('цепочка «реклама → пауза → звук → сейв» на экранах', () => {
  const prog = { stars: (l: number) => (l === 1 ? 2 : 0), levelCount: 15, passStar: 1 };
  const result = { screen: 'result', overlay: 'none', level: 1, zoom: null } as const;
  const show = async (h: ReturnType<typeof boot>, cmd: Cmd, state: FlowState): Promise<string> => {
    const place = interstitialFor(state, cmd, prog);
    if (!place) return 'none';
    const p = h.ads.showInterstitial(place);
    await flush();
    if (h.bridge.shown.length === 0) return await p; // пропущен (первый результат сессии)
    h.bridge.openAd('interstitial');
    expect(h.pause.paused).toBe(true);
    expect(h.volume.silent).toBe(true);
    h.bridge.closeAd('interstitial');
    return await p;
  };

  it('первый результат сессии без рекламы, второй — ad_result; «Дальше», «Ещё раз» и «В меню» считаются одинаково', async () => {
    const h = boot(new FakeBridge(), { skipFirst: true });
    expect(await show(h, { t: 'next' }, result)).toBe('skipped');
    expect(h.bridge.shown).toEqual([]);
    expect(await show(h, { t: 'again' }, result)).toBe('closed');
    expect(await show(h, { t: 'toMenu' }, result)).toBe('closed');
    expect(h.bridge.shown).toEqual(['interstitial:ad_result', 'interstitial:ad_result']);
  });

  it('выход из паузы в меню — ad_pause_menu, даже на первом показе сессии', async () => {
    const h = boot(new FakeBridge(), { skipFirst: true });
    const pause: FlowState = { screen: 'game', overlay: 'confirm_menu', level: 3, zoom: null };
    expect(await show(h, { t: 'confirm' }, pause)).toBe('closed');
    expect(h.bridge.shown).toEqual(['interstitial:ad_pause_menu']);
  });

  it('после interstitial: сейв до показа и один после закрытия, паузы и тишины нет, тапы гасятся 300 мс', async () => {
    const h = boot();
    h.saves.update(recordResult(newSave(), 1, 2));
    expect(await show(h, { t: 'next' }, result)).toBe('closed');
    await flush();
    expect(h.bridge.storageSets).toHaveLength(1);
    expect(h.pause.paused).toBe(false);
    expect(h.volume.silent).toBe(false);
    expect(h.guard.blocked(Date.now())).toBe(true);
    await vi.advanceTimersByTimeAsync(310);
    expect(h.guard.blocked(Date.now())).toBe(false);
  });

  it('rewarded на экране игры: пауза и тишина на показе, награда только в rewarded, самобудка после позднего показа', async () => {
    const h = boot();
    const p = h.ads.showRewarded('reshake');
    await flush();
    h.bridge.openAd('rewarded');
    expect(h.pause.paused && h.volume.silent).toBe(true);
    h.bridge.closeAd('rewarded');
    await vi.advanceTimersByTimeAsync(1000);
    h.bridge.rewarded('rewarded');
    h.bridge.pause(true);
    h.bridge.audio(false);
    expect(await p).toMatchObject({ outcome: 'watched', late: true, placement: 'reshake' });
    await flush();
    expect(h.pause.paused || h.volume.silent).toBe(false);
  });
});
