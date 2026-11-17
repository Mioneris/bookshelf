import { Game } from './game';
import { Play, type PlayEvents } from './play';
import { Shell } from './shell';
import { newSave } from '../domain/save';
import { Profile } from '../platform/profile';
import { AlwaysRewardGate } from '../platform/rewardGate';
import { PerfSampler } from '../platform/perfSample';
import { blockPageGestures, readSafeInsets, watchSize } from './page';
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
  const game = new Game(canvas);
  const q = new URLSearchParams(location.search);

  // порядок старта (PLATFORM §2.2): initialize → язык и звук → один storage.get → движок
  const services = await initPlaygama((globalThis as { bridge?: BridgeLike }).bridge, { gameVersion: __APP_VERSION__, timeoutMs: 8000 });
  const platform = services.platform;
  setLang(platform.language);
  if (__MEASURE__ && q.get('lang') === 'ru') setLang('ru');

  const pause = new PauseGate();
  // звуковой системы в Ф2б нет (Ф2г): приёмник тишины подключится к ней; mute игрока придёт из сейва
  const volume = new VolumeController(() => undefined);
  const saves = new SaveScheduler({ storage: services.storage, autosaveSec: config.save.autosaveSec, log: (m) => console.log(m) });
  const guard = new InputGuard(300);
  const runtime = wireRuntime({ platform, pause, volume, saves, guard, now: () => performance.now(), lateRewardMs: config.ads.lateRewardMs });
  // экраны (Ф2г) используют ads, analytics, guard и saves
  void new AdFlow({
    transport: services.ads,
    lateRewardMs: config.ads.lateRewardMs,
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
  saves.start();

  let devSide = 0;
  watchSize(container, (w, h) => game.setSize(w, h));
  await game.init();
  const events = {} as PlayEvents;
  const play = new Play(game, { analytics, platform, rewards: new AlwaysRewardGate(), guard, pause, now: () => performance.now(), events, isMuted: () => profile.save.settings.muted });
  const shell = new Shell({ game, play, profile, platform, analytics, volume, rewards: new AlwaysRewardGate(), guard, pause, now: () => performance.now() });
  Object.assign(events, shell.events);
  shell.loadProgress = 0.5;
  game.setInsets(readSafeInsets(devSide));
  window.addEventListener('resize', () => game.setInsets(readSafeInsets(devSide)));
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
    await dev.setupDev(game, { setDevSide: (v) => ((devSide = v), game.setInsets(readSafeInsets(devSide))), q, play });
  }
  // game_ready — ровно один раз, на первом кадре после исчезновения экрана загрузки
  game.afterNextFrame(() => platform.gameReady());
  if (pause.paused) game.stop();
  if (__MEASURE__) {
    window.__game = game;
    window.__play = play;
    window.__shell = shell;
  }
}

void boot();
