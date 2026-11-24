import { config } from '../../src/data/config';
import { AdFlow } from '../../src/platform/adFlow';
import { InputGuard } from '../../src/platform/inputGuard';
import { PauseGate } from '../../src/platform/pauseGate';
import { wireRuntime } from '../../src/platform/runtime';
import { SaveScheduler } from '../../src/platform/saveScheduler';
import { VolumeController } from '../../src/platform/volume';
import { createPlaygamaServices } from '../../src/services/playgama/adapter';
import { newSave, type SaveData } from '../../src/domain/save';
import { FakeBridge } from './fakeBridge';

/** Цепочка как в main.ts, на фейковом Bridge. */
export function boot(bridge: FakeBridge = new FakeBridge(), opts: { skipFirst?: boolean; late?: number } = {}) {
  const services = createPlaygamaServices(bridge, { gameVersion: '0.0.0', hostname: 'game.example' });
  const pause = new PauseGate();
  const sink: boolean[] = [];
  const volume = new VolumeController((s) => sink.push(s));
  const saves = new SaveScheduler({ storage: services.storage, autosaveSec: 20, log: () => undefined });
  const guard = new InputGuard(300);
  const logs: string[] = [];
  const runtime = wireRuntime({ platform: services.platform, pause, volume, saves, guard, now: () => Date.now(), lateRewardMs: opts.late ?? 3000, log: (m) => logs.push(m) });
  const ads = new AdFlow({
    transport: services.ads,
    lateRewardMs: opts.late ?? 3000,
    noEventMs: config.ads.noEventMs,
    openMs: config.ads.openMs,
    skipFirstResultOfSession: opts.skipFirst ?? false,
    beforeShow: async () => {
      runtime.beforeAd();
      await saves.flush();
    },
    afterShow: runtime.adFinished,
    log: (m) => logs.push(m),
  });
  const save: SaveData = newSave();
  return { bridge, services, pause, volume, sink, saves, guard, runtime, ads, logs, save };
}
