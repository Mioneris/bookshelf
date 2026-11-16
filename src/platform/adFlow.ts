import type { AdsPort, AdsTransport, InterstitialOutcome, InterstitialPlacement, RewardedPlacement, RewardedResult, Unsub } from './ports';

export interface AdFlowOptions {
  transport: AdsTransport;
  /** ads.lateRewardMs */
  lateRewardMs: number;
  /** ads.skipFirstResultOfSession: ad_result не показывается в первый раз за сессию */
  skipFirstResultOfSession: boolean;
  /** сохранить до показа (SaveScheduler.flush) */
  beforeShow?: () => Promise<void>;
  /** после окончания показа: закрытие окна и конец окна поздней награды */
  afterShow?: () => void;
  /** до первого события 2 с, от loading до открытия 30 с (PLATFORM §3.2) */
  noEventMs?: number;
  openMs?: number;
  log?: (msg: string) => void;
}

/**
 * Исходы рекламы: watched / closed / unavailable / error. Награда — только в состоянии rewarded
 * после opened; после closed ждём окно lateRewardMs. Всё, кроме watched, ничего не выдаёт.
 */
export class AdFlow implements AdsPort {
  private busy = false;
  private resultsShown = 0;
  private readonly noEventMs: number;
  private readonly openMs: number;
  private readonly log: (m: string) => void;

  constructor(private readonly o: AdFlowOptions) {
    this.noEventMs = o.noEventMs ?? 2000;
    this.openMs = o.openMs ?? 30000;
    this.log = o.log ?? ((m) => console.log(m));
  }

  get isRewardedSupported(): boolean {
    return this.o.transport.isRewardedSupported;
  }

  async showRewarded(placement: RewardedPlacement): Promise<RewardedResult> {
    if (!this.o.transport.isRewardedSupported || this.busy) return { outcome: 'unavailable', late: false, placement };
    this.busy = true;
    try {
      await this.o.beforeShow?.();
      return await this.runRewarded(placement);
    } finally {
      this.busy = false;
      this.o.afterShow?.();
    }
  }

  private runRewarded(placement: RewardedPlacement): Promise<RewardedResult> {
    const t = this.o.transport;
    return new Promise((resolve) => {
      let opened = false;
      let rewarded = false;
      let closed = false;
      let done = false;
      let granted: RewardedPlacement = placement;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let unsub: Unsub = () => undefined;
      const arm = (ms: number, outcome: RewardedResult['outcome']): void => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => finish(outcome, false), ms);
      };
      const finish = (outcome: RewardedResult['outcome'], late: boolean): void => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        unsub();
        this.log(`[bridge-ads] rewarded ${placement} → ${outcome}${late ? ' (late)' : ''}`);
        resolve({ outcome, late, placement: granted });
      };
      unsub = t.onRewardedState((s) => {
        this.log(`[bridge-ads] rewarded state ${s}`);
        if (done) return;
        if (s === 'loading') arm(this.openMs, 'unavailable');
        else if (s === 'opened') {
          opened = true;
          if (timer) clearTimeout(timer);
        } else if (s === 'rewarded') {
          if (!opened) return; // награда до opened — чужая или лишняя
          rewarded = true;
          granted = t.rewardedPlacement?.() ?? placement;
          if (closed) finish('watched', true);
        } else if (s === 'closed') {
          if (!opened || closed) return;
          closed = true;
          if (rewarded) finish('watched', false);
          else arm(this.o.lateRewardMs, 'closed');
        } else if (s === 'failed') finish('error', false);
      });
      arm(this.noEventMs, 'unavailable');
      t.showRewarded(placement);
    });
  }

  async showInterstitial(placement: InterstitialPlacement): Promise<InterstitialOutcome> {
    if (placement === 'ad_result') {
      this.resultsShown++;
      if (this.o.skipFirstResultOfSession && this.resultsShown === 1) return 'skipped';
    }
    if (this.busy) return 'unavailable';
    this.busy = true;
    try {
      await this.o.beforeShow?.();
      return await this.runInterstitial(placement);
    } finally {
      this.busy = false;
      this.o.afterShow?.();
    }
  }

  private runInterstitial(placement: InterstitialPlacement): Promise<InterstitialOutcome> {
    const t = this.o.transport;
    return new Promise((resolve) => {
      let opened = false;
      let done = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let unsub: Unsub = () => undefined;
      const arm = (ms: number): void => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => finish('unavailable'), ms);
      };
      const finish = (o: InterstitialOutcome): void => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        unsub();
        this.log(`[bridge-ads] interstitial ${placement} → ${o}`);
        resolve(o);
      };
      unsub = t.onInterstitialState((s) => {
        this.log(`[bridge-ads] interstitial state ${s}`);
        if (done) return;
        if (s === 'loading') arm(this.openMs);
        else if (s === 'opened') {
          opened = true;
          if (timer) clearTimeout(timer);
        } else if (s === 'closed') {
          if (opened) finish('closed');
        } else if (s === 'failed') finish(opened ? 'error' : 'unavailable');
      });
      arm(this.noEventMs);
      t.showInterstitial(placement);
    });
  }
}
