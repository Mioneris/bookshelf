import type { AdsPort, AnalyticsPort, RewardedPlacement } from '../platform/ports';
import type { PauseGate } from '../platform/pauseGate';

export interface RewardDeps {
  ads: AdsPort;
  pause: PauseGate;
  analytics: AnalyticsPort;
}

/** Ждёт, пока игра снова активна (пауза платформы, скрытая вкладка, чужая реклама сняты). */
export function whenActive(pause: PauseGate): Promise<void> {
  if (!pause.paused) return Promise.resolve();
  return new Promise((resolve) => {
    const off = pause.onChange((paused) => {
      if (paused) return;
      off();
      resolve();
    });
  });
}

/**
 * Награда за рекламу: показ через AdFlow. true — награда засчитана (состояние rewarded, в том числе позднее
 * в окне ads.lateRewardMs) и сцена снова активна. Отказ, закрытие без награды, unavailable и error ничего не дают.
 */
export async function requestReward(d: RewardDeps, placement: RewardedPlacement): Promise<boolean> {
  d.analytics.send('rewarded_offer', { kind: placement });
  const r = await d.ads.showRewarded(placement);
  if (r.outcome !== 'watched') return false;
  await whenActive(d.pause);
  d.analytics.send('rewarded_done', { kind: placement });
  return true;
}
