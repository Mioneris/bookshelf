// Фейки портов с управляемыми событиями: игра и тесты работают без платформы.
import type { AdState, AdsTransport, InterstitialPlacement, Language, PlatformPort, RewardedPlacement, StoragePort, Unsub } from './ports';

class Emitter<T> {
  private readonly subs = new Set<(v: T) => void>();
  on(cb: (v: T) => void): Unsub {
    this.subs.add(cb);
    return () => this.subs.delete(cb);
  }
  emit(v: T): void {
    for (const cb of [...this.subs]) cb(v);
  }
}

export class FakePlatform implements PlatformPort {
  language: Language = 'en';
  audioEnabled = true;
  paused = false;
  hidden = false;
  adOpen = false;
  isRewardedSupported = true;
  isExternalLinksAllowed = false;
  readonly messages: string[] = [];
  private ready = false;
  private readonly pauseE = new Emitter<boolean>();
  private readonly audioE = new Emitter<boolean>();
  private readonly hiddenE = new Emitter<boolean>();
  private readonly adE = new Emitter<boolean>();

  gameReady(): void {
    if (this.ready) return;
    this.ready = true;
    this.messages.push('game_ready');
  }
  levelStarted(l: number): void {
    this.messages.push(`level_started:${l}`);
  }
  levelCompleted(l: number): void {
    this.messages.push(`level_completed:${l}`);
  }
  levelPaused(l: number): void {
    this.messages.push(`level_paused:${l}`);
  }
  levelResumed(l: number): void {
    this.messages.push(`level_resumed:${l}`);
  }
  inGameLoading(a: boolean): void {
    this.messages.push(a ? 'in_game_loading_started' : 'in_game_loading_stopped');
  }
  onPause = (cb: (v: boolean) => void): Unsub => this.pauseE.on(cb);
  onAudio = (cb: (v: boolean) => void): Unsub => this.audioE.on(cb);
  onHidden = (cb: (v: boolean) => void): Unsub => this.hiddenE.on(cb);
  onAdOpen = (cb: (v: boolean) => void): Unsub => this.adE.on(cb);

  // управление из теста
  setPaused(v: boolean): void {
    this.paused = v;
    this.pauseE.emit(v);
  }
  setAudio(v: boolean): void {
    this.audioEnabled = v;
    this.audioE.emit(v);
  }
  setHidden(v: boolean): void {
    this.hidden = v;
    this.hiddenE.emit(v);
  }
  setAdOpen(v: boolean): void {
    this.adOpen = v;
    this.adE.emit(v);
  }
}

export class FakeStorage implements StoragePort {
  readonly data = new Map<string, string>();
  gets = 0;
  sets = 0;
  failSet = false;
  async get(key: string): Promise<string | null> {
    this.gets++;
    return this.data.get(key) ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    this.sets++;
    if (this.failSet) throw new Error('set failed');
    this.data.set(key, value);
  }
}

export class FakeAdsTransport implements AdsTransport {
  isRewardedSupported = true;
  readonly shown: string[] = [];
  private readonly rE = new Emitter<AdState>();
  private readonly iE = new Emitter<AdState>();
  showRewarded(p: RewardedPlacement): void {
    this.shown.push(`rewarded:${p}`);
  }
  showInterstitial(p: InterstitialPlacement): void {
    this.shown.push(`interstitial:${p}`);
  }
  onRewardedState = (cb: (s: AdState) => void): Unsub => this.rE.on(cb);
  onInterstitialState = (cb: (s: AdState) => void): Unsub => this.iE.on(cb);
  rewarded(s: AdState): void {
    this.rE.emit(s);
  }
  interstitial(s: AdState): void {
    this.iE.emit(s);
  }
}
