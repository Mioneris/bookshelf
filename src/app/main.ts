import { Game } from './game';
import { Play, type PlayEvents } from './play';
import { Shell } from './shell';
import { newSave } from '../domain/save';
import { Profile } from '../platform/profile';
import { PerfSampler } from '../platform/perfSample';
import { blockPageGestures, parseDevSafe, readSafeInsets, watchSize } from './page';
import { setLang } from '../i18n/strings';
import { t } from '../i18n/strings';
import { config } from '../data/config';
import { AdFlow } from '../platform/adFlow';
import { LimitedAnalytics } from '../platform/analytics';
import { InputGuard } from '../platform/inputGuard';
import { PauseGate } from '../platform/pauseGate';
import { SaveScheduler } from '../platform/saveScheduler';
import { wireRuntime } from '../platform/runtime';
import { VolumeController } from '../platform/volume';
import { AudioEngine } from '../audio/engine';
import { HeapVoices } from '../audio/heapVoices';
import { SoundCues } from '../audio/cues';
import { audioUrl } from '../data/assets';
import { initPlaygama } from '../services/playgama/init';
import type { BridgeLike } from '../services/playgama/bridgeTypes';

declare global {
  interface Window {
    __game?: Game;
    __play?: Play;
    __shell?: Shell;
  }
}

async function boot(): Promise<void> {
  const container = document.getElementById('app')!;
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  blockPageGestures(canvas);
  const q = new URLSearchParams(location.search);
  const det = __MEASURE__ && (await import('../dev/det')).installDet(q); // стенд кадров: зерно и фиксированный шаг
  const game = new Game(canvas);
  game.detMode = det;

  // порядок старта (PLATFORM §2.2): initialize → язык и звук → один storage.get → движок
  const services = await initPlaygama((globalThis as { bridge?: BridgeLike }).bridge, { gameVersion: __APP_VERSION__, timeoutMs: 8000 });
  let platform = services.platform;
  let adsTransport = services.ads;
  if (__MEASURE__ && q.get('ads')) {
    // dev: заглушка рекламы (показ проходит как настоящий); в обычный dist не попадает
    const stub = (await import('../dev/stubAds')).createStubAds(q.get('ads') === 'skip' ? 'skip' : 'ok');
    platform = stub.wrap(platform);
    adsTransport = stub.transport;
  }
  setLang(platform.language);
  if (__MEASURE__ && q.get('lang') === 'ru') setLang('ru');

  const pause = new PauseGate();
  // звук: файлы из config.json → audio; тишина складывается в VolumeController (mute игрока приходит из сейва)
  const audio = new AudioEngine({ cfg: config.audio, url: audioUrl, onLoading: (a) => platform.inGameLoading(a) });
  audio.attach(window);
  const volume = new VolumeController((silent) => audio.setSilent(silent));
  const saves = new SaveScheduler({ storage: services.storage, autosaveSec: config.save.autosaveSec, log: (m) => console.log(m) });
  const guard = new InputGuard(300);
  const runtime = wireRuntime({ platform, pause, volume, saves, guard, now: () => performance.now(), lateRewardMs: config.ads.lateRewardMs });
  const ads = new AdFlow({
    transport: adsTransport,
    lateRewardMs: config.ads.lateRewardMs,
    noEventMs: config.ads.noEventMs,
    openMs: config.ads.openMs,
    skipFirstResultOfSession: config.ads.skipFirstResultOfSession,
    beforeShow: async () => {
      runtime.beforeAd();
      await saves.flush();
    },
    afterShow: runtime.adFinished,
  });
  const analytics = new LimitedAnalytics({ transport: services.sendAnalytics, maxEventsPerMin: config.analytics.maxEventsPerMin, enabled: services.analyticsEnabled, now: () => Date.now() });
  let save = await saves.load();
  const q2 = __MEASURE__ ? q : new URLSearchParams();
  if (q2.get('fresh') === '1') save = newSave(); // dev: чистый сейв (перезапишется первым ключевым событием)
  const profile = new Profile(save, saves);
  volume.set('player', save.settings.muted);
  if (__MEASURE__ && q.get('mute') === '1') volume.set('platform', true); // dev: платформа выключила звук
  saves.start();

  let devSide = 0;
  watchSize(container, (w, h) => game.setSize(w, h));
  await game.init();
  const events = {} as PlayEvents;
  const heap = new HeapVoices(config.audio, Math.random, (slot) => audio.durationMs(slot));
  game.tray.setContactSink((e) => {
    const p = heap.handle({ body: e.body, speedMps: e.speedMps, isItem: e.isItem, t: performance.now() });
    if (p) audio.play(p.slot, { gain: p.gain, rate: p.rate });
  });
  const play = new Play(game, { analytics, platform, ads, guard, pause, now: () => performance.now(), events, isMuted: () => profile.save.settings.muted });
  const cues = new SoundCues(config.audio, heap); // постановка и финал: слот, громкость и лимиты из config.json → audio
  const sfx = {
    play: (name: string): void => {
      const p = cues.resolve(name, performance.now());
      if (p) audio.play(p.slot, { gain: p.gain, rate: p.rate });
    },
    stop: (): void => audio.stopEffects(), // пауза-оверлей: звучащее (сыпучий фон кучи) обрывается
  };
  const shell = new Shell({ game, play, profile, platform, analytics, volume, ads, sfx, guard, pause, now: () => performance.now() });
  Object.assign(events, shell.events);
  shell.loadProgress = 0.5;
  const devInsets = __MEASURE__ ? parseDevSafe(q) : null; // dev: ?safe=top,right,bottom,left — вырез числами (стенд кадров)
  game.setInsets(readSafeInsets(devSide, devInsets));
  window.addEventListener('resize', () => game.setInsets(readSafeInsets(devSide, devInsets)));
  // экран загрузки рисуется, пока партия и тема готовятся (game_ready — после его исчезновения)
  await play.init();
  game.start();
  shell.loadProgress = 0.7;
  pause.onChange((paused) => {
    if (paused) {
      play.cancelGesture();
      game.stop();
    } else game.start();
  });
  // performance_sample раз в ≈ 30 с на активном геймплее (PerfSampler: кадры считаются, только пока цикл идёт)
  const sampler = new PerfSampler({ targetFps: 60, gameVersion: __APP_VERSION__ });
  game.onStep(() => sampler.frame(game.lastFrameMs));
  setInterval(() => {
    const sample = sampler.take();
    if (sample) analytics.send('performance_sample', sample);
  }, 30000);
  const devLevel = __MEASURE__ ? Math.min(config.levels.length, Math.max(1, Number(q.get('level')) || 0)) : 0;
  await shell.begin({ level: __MEASURE__ && q.get('level') ? devLevel : undefined, screen: __MEASURE__ ? (q.get('screen') ?? undefined) : undefined });

  const reload = document.getElementById('reload') as HTMLButtonElement;
  game.onContextLost = () => {
    reload.textContent = t('context.reload');
    reload.style.display = 'flex';
  };
  reload.addEventListener('click', () => location.reload());
  game.onContextRestored = (ok) => {
    if (ok) reload.style.display = 'none';
    else location.reload();
  };

  if (__MEASURE__) {
    const dev = await import('../dev/devMain');
    await dev.setupDev(game, { setDevSide: (v) => ((devSide = v), game.setInsets(readSafeInsets(devSide, devInsets))), q, play });
  }
  // game_ready — ровно один раз, на первом кадре после исчезновения экрана загрузки
  game.afterNextFrame(() => {
    platform.gameReady();
    void audio.loadAfterReady(); // музыка и эффекты — только после game_ready
  });
  if (pause.paused) game.stop();
  if (__MEASURE__) {
    window.__game = game;
    window.__play = play;
    window.__shell = shell;
  }
}

void boot();
