// Заглушка рекламы для проверки без платформы (только dev и сборка замеров): показ проходит как настоящий —
// состояния loading → opened → (rewarded) → closed, окно рекламы открыто, пауза и тишина идут по обычной цепочке.
import type { AdState, AdsTransport, InterstitialPlacement, PlatformPort, RewardedPlacement, Unsub } from '../platform/ports';

export interface StubAds {
  transport: AdsTransport;
  wrap(p: PlatformPort): PlatformPort;
}

/** mode ok — награда выдаётся; skip — реклама закрывается без награды. */
export function createStubAds(mode: 'ok' | 'skip', showMs = 1500): StubAds {
  let open = false;
  const openSubs = new Set<(v: boolean) => void>();
  const rSubs = new Set<(s: AdState) => void>();
  const iSubs = new Set<(s: AdState) => void>();
  let placement: RewardedPlacement | null = null;
  const setOpen = (v: boolean): void => {
    open = v;
    for (const cb of [...openSubs]) cb(v);
  };
  const run = (subs: Set<(s: AdState) => void>, reward: boolean): void => {
    const emit = (s: AdState): void => void [...subs].forEach((cb) => cb(s));
    setTimeout(() => emit('loading'), 0);
    setTimeout(() => {
      setOpen(true);
      emit('opened');
    }, 150);
    setTimeout(() => {
      if (reward) emit('rewarded');
      setOpen(false);
      emit('closed');
    }, 150 + showMs);
  };
  const transport: AdsTransport = {
    isRewardedSupported: true,
    showRewarded: (p: RewardedPlacement) => {
      placement = p;
      run(rSubs, mode === 'ok');
    },
    showInterstitial: (_p: InterstitialPlacement) => run(iSubs, false),
    onRewardedState: (cb): Unsub => (rSubs.add(cb), () => rSubs.delete(cb)),
    onInterstitialState: (cb): Unsub => (iSubs.add(cb), () => iSubs.delete(cb)),
    rewardedPlacement: () => placement,
  };
  const wrap = (p: PlatformPort): PlatformPort =>
    new Proxy(p, {
      get(t, k) {
        if (k === 'adOpen') return open;
        if (k === 'isRewardedSupported') return true;
        if (k === 'onAdOpen') return (cb: (v: boolean) => void): Unsub => (openSubs.add(cb), () => openSubs.delete(cb));
        return Reflect.get(t, k);
      },
    });
  return { transport, wrap };
}
