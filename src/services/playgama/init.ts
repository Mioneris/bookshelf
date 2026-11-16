import { FakeAdsTransport, FakePlatform, FakeStorage } from '../../platform/fakes';
import { createPlaygamaServices, type PlaygamaServices } from './adapter';
import type { BridgeLike } from './bridgeTypes';

export interface InitOptions {
  gameVersion: string;
  /** initialize дольше этого — безопасные значения (PLATFORM §2.2) */
  timeoutMs: number;
  log?: (msg: string) => void;
}

/** Безопасные значения: EN, звук включён, рекламы нет, сейв в памяти. */
export function safeServices(): PlaygamaServices {
  const platform = new FakePlatform();
  platform.isRewardedSupported = false;
  const ads = new FakeAdsTransport();
  ads.isRewardedSupported = false;
  return { platform, storage: new FakeStorage(), ads, sendAnalytics: () => undefined, analyticsEnabled: false, dispose: () => undefined };
}

/**
 * `bridge.initialize()` с таймаутом. Сбой или молчание игру не роняют. playgama-bridge.js уже загружен
 * первым скриптом в <head>; в локальном режиме (mock) Bridge работает без платформы.
 */
export async function initPlaygama(bridge: BridgeLike | undefined, o: InitOptions): Promise<PlaygamaServices> {
  const log = o.log ?? ((m: string) => console.log(m));
  if (!bridge) {
    log('[bridge] не найден — безопасные значения');
    return safeServices();
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      bridge.initialize(),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error('initialize: таймаут')), o.timeoutMs);
      }),
    ]);
  } catch (e) {
    log(`[bridge] ${String(e)} — безопасные значения`);
    return safeServices();
  } finally {
    clearTimeout(timer);
  }
  return createPlaygamaServices(bridge, { gameVersion: o.gameVersion, hostname: globalThis.location?.hostname ?? '' });
}
