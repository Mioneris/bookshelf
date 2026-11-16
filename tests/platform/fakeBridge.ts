import type { BridgeLike, Listener } from '../../src/services/playgama/bridgeTypes';

export const EVENT_NAME = {
  PAUSE_STATE_CHANGED: 'pause_state_changed',
  AUDIO_STATE_CHANGED: 'audio_state_changed',
  VISIBILITY_STATE_CHANGED: 'visibility_state_changed',
  INTERSTITIAL_STATE_CHANGED: 'interstitial_state_changed',
  REWARDED_STATE_CHANGED: 'rewarded_state_changed',
};

/** Фейковый Bridge: события и вызовы под управлением теста. */
export class FakeBridge implements BridgeLike {
  private readonly subs = new Map<string, Set<Listener>>();
  gameVersion: string | null = null;
  EVENT_NAME = EVENT_NAME;
  initialized = false;
  initialize: BridgeLike['initialize'] = async () => {
    this.initialized = true;
  };
  readonly messages: { message: string; options?: Record<string, unknown> }[] = [];
  readonly storageSets: unknown[][] = [];
  readonly storageGets: unknown[] = [];
  readonly sent: { name: string; data?: unknown }[] = [];
  readonly shown: string[] = [];
  store: Record<string, unknown> = {};
  /** форма ответа storage.get: массив, объект или голое значение */
  getForm: 'array' | 'object' | 'bare' = 'array';
  throwOnSend = false;

  platform = {
    language: 'ru-RU',
    isAudioEnabled: true,
    isPaused: false,
    isExternalLinksAllowed: false,
    sendMessage: async (message: string, options?: Record<string, unknown>): Promise<unknown> => {
      this.messages.push({ message, options });
      return undefined;
    },
  };
  storage = {
    get: async (key: string | string[]): Promise<unknown> => {
      this.storageGets.push(key);
      const k = Array.isArray(key) ? key[0]! : key;
      const v = this.store[k] ?? null;
      return this.getForm === 'array' ? [v] : this.getForm === 'object' ? { [k]: v } : v;
    },
    set: async (key: string | string[], value: unknown | unknown[]): Promise<void> => {
      this.storageSets.push([key, value]);
      const k = Array.isArray(key) ? key[0]! : key;
      this.store[k] = Array.isArray(value) ? value[0] : value;
    },
  };
  advertisement = {
    isRewardedSupported: true,
    rewardedPlacement: null as string | null,
    showRewarded: (p?: string | null): void => void this.shown.push(`rewarded:${p}`),
    showInterstitial: (p?: string | null): void => void this.shown.push(`interstitial:${p}`),
  };
  analytics = {
    send: (name: string, data?: Record<string, unknown>): void => {
      if (this.throwOnSend) throw new Error('boom');
      this.sent.push({ name, data });
    },
  };

  on(event: string, cb: Listener): void {
    let s = this.subs.get(event);
    if (!s) this.subs.set(event, (s = new Set()));
    s.add(cb);
  }
  off(event: string, cb?: Listener): void {
    if (cb) this.subs.get(event)?.delete(cb);
    else this.subs.delete(event);
  }
  emit(event: string, value: unknown): void {
    for (const cb of [...(this.subs.get(event) ?? [])]) cb(value);
  }
  listeners(): number {
    return [...this.subs.values()].reduce((n, s) => n + s.size, 0);
  }

  // удобные события Bridge
  pause(v: boolean): void {
    this.platform.isPaused = v;
    this.emit(EVENT_NAME.PAUSE_STATE_CHANGED, v);
  }
  audio(v: boolean): void {
    this.platform.isAudioEnabled = v;
    this.emit(EVENT_NAME.AUDIO_STATE_CHANGED, v);
  }
  visibility(v: 'visible' | 'hidden'): void {
    this.emit(EVENT_NAME.VISIBILITY_STATE_CHANGED, v);
  }
  interstitial(s: string): void {
    this.emit(EVENT_NAME.INTERSTITIAL_STATE_CHANGED, s);
  }
  rewarded(s: string): void {
    this.emit(EVENT_NAME.REWARDED_STATE_CHANGED, s);
  }
  /** как Bridge: на opened — pause on и audio off, на closed — pause off и audio on */
  openAd(kind: 'interstitial' | 'rewarded'): void {
    this[kind]('loading');
    this[kind]('opened');
    this.pause(true);
    this.audio(false);
  }
  closeAd(kind: 'interstitial' | 'rewarded'): void {
    this[kind]('closed');
    this.pause(false);
    this.audio(true);
  }
}
