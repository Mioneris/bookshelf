import type { AdState, AdsTransport, AnalyticsData, InterstitialPlacement, Language, PlatformPort, RewardedPlacement, StoragePort, Unsub } from '../../platform/ports';
import type { BridgeLike, Listener } from './bridgeTypes';

const PLACEMENTS: RewardedPlacement[] = ['hint', 'reshake', 'double_chance'];

/** Только en / ru, остальное — en (PLATFORM §13). */
export function normalizeLanguage(raw: unknown): Language {
  return typeof raw === 'string' && raw.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

class Subs<T> {
  private readonly set = new Set<(v: T) => void>();
  on(cb: (v: T) => void): Unsub {
    this.set.add(cb);
    return () => this.set.delete(cb);
  }
  emit(v: T): void {
    for (const cb of [...this.set]) cb(v);
  }
}

const AD_STATES: AdState[] = ['loading', 'opened', 'closed', 'failed', 'rewarded'];
const asState = (v: unknown): AdState | null => (typeof v === 'string' && (AD_STATES as string[]).includes(v) ? (v as AdState) : null);

export interface PlaygamaServices {
  platform: PlatformPort;
  storage: StoragePort;
  ads: AdsTransport;
  /** транспорт аналитики: ошибки глотает LimitedAnalytics */
  sendAnalytics(name: string, data?: AnalyticsData): void;
  /** на localhost аналитика не шлётся */
  analyticsEnabled: boolean;
  dispose(): void;
}

export interface AdapterOptions {
  gameVersion: string;
  hostname: string;
}

/** Порты поверх Bridge. Все события Bridge приходят сюда и больше никуда. */
export function createPlaygamaServices(bridge: BridgeLike, o: AdapterOptions): PlaygamaServices {
  const ev = bridge.EVENT_NAME;
  bridge.gameVersion = o.gameVersion;

  const pauseE = new Subs<boolean>();
  const audioE = new Subs<boolean>();
  const hiddenE = new Subs<boolean>();
  const adE = new Subs<boolean>();
  const rewardedE = new Subs<AdState>();
  const interstitialE = new Subs<AdState>();

  const st = {
    paused: !!bridge.platform.isPaused,
    audio: bridge.platform.isAudioEnabled !== false,
    hidden: false,
    interstitialOpen: false,
    rewardedOpen: false,
    adOpen: false,
    ready: false,
  };
  const syncAd = (): void => {
    const open = st.interstitialOpen || st.rewardedOpen;
    if (open !== st.adOpen) {
      st.adOpen = open;
      adE.emit(open);
    }
  };

  const handlers: [string, Listener][] = [
    [
      ev['PAUSE_STATE_CHANGED']!,
      (v) => {
        st.paused = !!v;
        pauseE.emit(st.paused);
      },
    ],
    [
      ev['AUDIO_STATE_CHANGED']!,
      (v) => {
        st.audio = !!v;
        audioE.emit(st.audio);
      },
    ],
    [
      ev['VISIBILITY_STATE_CHANGED']!,
      (v) => {
        st.hidden = v === 'hidden';
        hiddenE.emit(st.hidden);
      },
    ],
    [
      ev['INTERSTITIAL_STATE_CHANGED']!,
      (v) => {
        const s = asState(v);
        if (!s) return;
        if (s === 'opened') st.interstitialOpen = true;
        else if (s === 'closed' || s === 'failed') st.interstitialOpen = false;
        syncAd();
        interstitialE.emit(s);
      },
    ],
    [
      ev['REWARDED_STATE_CHANGED']!,
      (v) => {
        const s = asState(v);
        if (!s) return;
        if (s === 'opened') st.rewardedOpen = true;
        else if (s === 'closed' || s === 'failed') st.rewardedOpen = false;
        syncAd();
        rewardedE.emit(s);
      },
    ],
  ];
  for (const [name, cb] of handlers) bridge.on(name, cb);

  const platform: PlatformPort = {
    language: normalizeLanguage(bridge.platform.language),
    get audioEnabled() {
      return st.audio;
    },
    get paused() {
      return st.paused;
    },
    get hidden() {
      return st.hidden;
    },
    get adOpen() {
      return st.adOpen;
    },
    isRewardedSupported: !!bridge.advertisement.isRewardedSupported,
    isExternalLinksAllowed: !!bridge.platform.isExternalLinksAllowed,
    gameReady() {
      if (st.ready) return;
      st.ready = true;
      void bridge.platform.sendMessage('game_ready').catch(() => undefined);
    },
    levelStarted: (l) => void bridge.platform.sendMessage('level_started', { level: String(l) }).catch(() => undefined),
    levelCompleted: (l) => void bridge.platform.sendMessage('level_completed', { level: String(l) }).catch(() => undefined),
    levelPaused: (l) => void bridge.platform.sendMessage('level_paused', { level: String(l) }).catch(() => undefined),
    levelResumed: (l) => void bridge.platform.sendMessage('level_resumed', { level: String(l) }).catch(() => undefined),
    inGameLoading: (a) => void bridge.platform.sendMessage(a ? 'in_game_loading_started' : 'in_game_loading_stopped').catch(() => undefined),
    onPause: (cb) => pauseE.on(cb),
    onAudio: (cb) => audioE.on(cb),
    onHidden: (cb) => hiddenE.on(cb),
    onAdOpen: (cb) => adE.on(cb),
  };

  const storage: StoragePort = {
    async get(key) {
      // форма ответа для массива ключей не описана: принимаем массив, объект «ключ → значение» и голое значение
      const r = await bridge.storage.get([key], false);
      let v: unknown = r;
      if (Array.isArray(r)) v = r[0];
      else if (r && typeof r === 'object') v = (r as Record<string, unknown>)[key];
      if (v === null || v === undefined) return null;
      return typeof v === 'string' ? v : JSON.stringify(v);
    },
    async set(key, value) {
      await bridge.storage.set([key], [value]);
    },
  };

  const ads: AdsTransport = {
    isRewardedSupported: platform.isRewardedSupported,
    showRewarded: (p) => bridge.advertisement.showRewarded(p),
    showInterstitial: (p: InterstitialPlacement) => bridge.advertisement.showInterstitial(p),
    onRewardedState: (cb) => rewardedE.on(cb),
    onInterstitialState: (cb) => interstitialE.on(cb),
    rewardedPlacement: () => {
      const p = bridge.advertisement.rewardedPlacement;
      return p && (PLACEMENTS as string[]).includes(p) ? (p as RewardedPlacement) : null;
    },
  };

  return {
    platform,
    storage,
    ads,
    sendAnalytics: (name, data) => bridge.analytics.send(name, data),
    analyticsEnabled: !['localhost', '127.0.0.1', '[::1]', ''].includes(o.hostname),
    dispose: () => handlers.forEach(([n, cb]) => bridge.off(n, cb)),
  };
}
