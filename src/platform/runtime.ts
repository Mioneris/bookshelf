import type { PauseGate } from './pauseGate';
import type { PlatformPort } from './ports';
import type { SaveScheduler } from './saveScheduler';
import type { VolumeController } from './volume';
import type { InputGuard } from './inputGuard';

export interface RuntimeDeps {
  platform: PlatformPort;
  pause: PauseGate;
  volume: VolumeController;
  saves: SaveScheduler;
  guard: InputGuard;
  now: () => number;
  lateRewardMs: number;
  log?: (msg: string) => void;
}

/**
 * Цепочка «реклама → пауза → звук → сейв». Три источника паузы и тишины: события платформы,
 * видимость страницы и состояние рекламы (включая чужой показ). Под окном рекламы запись закрыта;
 * по закрытии — один flush; после рекламы тапы гасятся на 300 мс; самобудка: Bridge после позднего
 * rewarded снова ставит pause/audio off и не снимает — игра снимает то, что поставила реклама.
 * Возвращает отписку, `beforeAd()` (AdFlow.beforeShow: запомнить состояние платформы до нашего показа) и `adFinished()` (AdFlow.afterShow).
 */
export function wireRuntime(d: RuntimeDeps): { dispose: () => void; beforeAd: () => void; adFinished: () => void } {
  const p = d.platform;
  const log = d.log ?? ((m: string) => console.log(m));
  let platformBeforeAd: { paused: boolean; audio: boolean } | null = null;

  d.pause.set('platform', p.paused);
  d.pause.set('hidden', p.hidden);
  d.volume.set('platform', !p.audioEnabled);
  d.volume.set('hidden', p.hidden);
  if (p.adOpen) {
    d.pause.set('ad', true);
    d.volume.set('ad', true);
    d.saves.setBlocked(true);
  }
  d.volume.apply();

  const subs = [
    p.onPause((paused) => {
      log(`[bridge-ads] platform pause ${paused}`);
      d.pause.set('platform', paused);
    }),
    p.onAudio((enabled) => {
      log(`[bridge-ads] platform audio ${enabled}`);
      d.volume.set('platform', !enabled);
    }),
    p.onHidden((hidden) => {
      log(`[bridge-ads] page hidden ${hidden}`);
      d.pause.set('hidden', hidden);
      d.volume.set('hidden', hidden);
      if (hidden) void d.saves.flush();
    }),
    p.onAdOpen((open) => {
      log(`[bridge-ads] ad open ${open}`);
      if (open) {
        // что было до рекламы: нужно для самобудки
        platformBeforeAd ??= { paused: p.paused, audio: p.audioEnabled };
        d.saves.setBlocked(true);
      }
      d.pause.set('ad', open);
      d.volume.set('ad', open);
      if (!open) {
        d.guard.arm(d.now());
        d.saves.setBlocked(false); // один flush, только если состояние изменилось
      }
    }),
  ];

  const beforeAd = (): void => {
    platformBeforeAd = { paused: p.paused, audio: p.audioEnabled };
  };

  const adFinished = (): void => {
    // реклама окончена (closed и окно поздней награды): снять паузу и тишину, поставленные Bridge на время рекламы
    const before = platformBeforeAd;
    platformBeforeAd = null;
    if (!before) return;
    if (!before.paused) d.pause.set('platform', false);
    if (before.audio) d.volume.set('platform', false);
    d.guard.arm(d.now());
  };

  return { dispose: () => subs.forEach((u) => u()), beforeAd, adFinished };
}
