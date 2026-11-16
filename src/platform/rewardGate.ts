import type { RewardedPlacement } from './ports';

/**
 * Выдача награды за кнопки «Реклама: …». В Ф2в — фейк «всегда выдаёт» без показа;
 * в Ф2г заменяется на обёртку над AdFlow.showRewarded (награда только в состоянии `rewarded`).
 */
export interface RewardGate {
  request(placement: RewardedPlacement): Promise<boolean>;
}

export class AlwaysRewardGate implements RewardGate {
  readonly requests: RewardedPlacement[] = [];
  async request(placement: RewardedPlacement): Promise<boolean> {
    this.requests.push(placement);
    return true;
  }
}
