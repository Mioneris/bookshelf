// Порты платформы (PLATFORM.md §2.1). Игра видит только их; Bridge живёт в src/services/<платформа>/.
export type Unsub = () => void;
export type Language = 'en' | 'ru';

export interface PlatformPort {
  readonly language: Language;
  /** платформа разрешила звук (AUDIO_STATE_CHANGED) */
  readonly audioEnabled: boolean;
  /** платформа поставила паузу (PAUSE_STATE_CHANGED) */
  readonly paused: boolean;
  /** страница скрыта (VISIBILITY_STATE_CHANGED); visibilitychange игра напрямую не слушает */
  readonly hidden: boolean;
  /** окно рекламы открыто: наш показ или чужой */
  readonly adOpen: boolean;
  readonly isRewardedSupported: boolean;
  /** внешних ссылок в игре нет; флаг нужен только чтобы их не показывать */
  readonly isExternalLinksAllowed: boolean;
  /** ровно один раз на первом играбельном кадре; повторные вызовы игнорируются */
  gameReady(): void;
  levelStarted(level: number): void;
  levelCompleted(level: number): void;
  levelPaused(level: number): void;
  levelResumed(level: number): void;
  inGameLoading(active: boolean): void;
  onPause(cb: (paused: boolean) => void): Unsub;
  onAudio(cb: (enabled: boolean) => void): Unsub;
  onHidden(cb: (hidden: boolean) => void): Unsub;
  onAdOpen(cb: (open: boolean) => void): Unsub;
}

export interface StoragePort {
  /** один ключ; null — нет ключа или хранилище недоступно */
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export type RewardedPlacement = 'hint' | 'reshake' | 'double_chance';
export type InterstitialPlacement = 'ad_result' | 'ad_pause_menu';
export type AdState = 'loading' | 'opened' | 'closed' | 'failed' | 'rewarded';

/** Сырая реклама платформы: вызовы показа и состояния (в том числе чужие). Логика — AdFlow. */
export interface AdsTransport {
  readonly isRewardedSupported: boolean;
  showRewarded(placement: RewardedPlacement): void;
  showInterstitial(placement: InterstitialPlacement): void;
  onRewardedState(cb: (state: AdState) => void): Unsub;
  onInterstitialState(cb: (state: AdState) => void): Unsub;
  /** placement показа, который платформа отдаёт в состоянии rewarded (bridge.advertisement.rewardedPlacement) */
  rewardedPlacement?(): RewardedPlacement | null;
}

export type RewardedOutcome = 'watched' | 'closed' | 'unavailable' | 'error';
export type InterstitialOutcome = 'closed' | 'unavailable' | 'error' | 'skipped';
export interface RewardedResult {
  outcome: RewardedOutcome;
  /** награда пришла после closed, в окне ads.lateRewardMs */
  late: boolean;
  /** за какое действие награда: placement, который платформа назвала в состоянии rewarded (иначе наш) */
  placement: RewardedPlacement;
}

export interface AdsPort {
  readonly isRewardedSupported: boolean;
  showRewarded(placement: RewardedPlacement): Promise<RewardedResult>;
  showInterstitial(placement: InterstitialPlacement): Promise<InterstitialOutcome>;
}

export type AnalyticsData = Record<string, string | number | boolean>;
export interface AnalyticsPort {
  send(name: string, data?: AnalyticsData): void;
}
