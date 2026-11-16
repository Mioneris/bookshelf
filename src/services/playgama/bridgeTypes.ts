// То, что игра использует из Bridge (типы пакета не тянем: узкий контракт проще подменить в тестах).
export type Listener = (value: unknown) => void;

export interface BridgeLike {
  initialize(options?: Record<string, unknown>): Promise<void>;
  on(event: string, cb: Listener): void;
  off(event: string, cb?: Listener): void;
  gameVersion: string | null;
  EVENT_NAME: Record<string, string>;
  platform: {
    language: string;
    isAudioEnabled: boolean;
    isPaused: boolean;
    isExternalLinksAllowed: boolean;
    sendMessage(message: string, options?: Record<string, unknown>): Promise<unknown>;
  };
  storage: {
    get(key: string | string[], tryParseJson?: boolean): Promise<unknown>;
    set(key: string | string[], value: unknown | unknown[]): Promise<void>;
  };
  advertisement: {
    isRewardedSupported: boolean;
    rewardedPlacement: string | null;
    showRewarded(placement?: string | null): void;
    showInterstitial(placement?: string | null): void;
  };
  analytics: { send(name: string, data?: Record<string, unknown>): void };
}
