import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../../src/audio/engine';
import { config } from '../../src/data/config';

// двойник Web Audio: считает запущенные и остановленные источники
class FakeSource {
  buffer: unknown = null;
  playbackRate = { value: 1 };
  started = false;
  stopped = false;
  private ended: (() => void)[] = [];
  connect(n: unknown): unknown {
    return n;
  }
  addEventListener(e: string, f: () => void): void {
    if (e === 'ended') this.ended.push(f);
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
    this.ended.forEach((f) => f());
  }
}
const sources: FakeSource[] = [];
class FakeCtx {
  state = 'running';
  destination = {};
  createGain(): { gain: { value: number }; connect: (n: unknown) => unknown; disconnect: () => void } {
    return { gain: { value: 1 }, connect: (n) => n, disconnect: () => undefined };
  }
  createBufferSource(): FakeSource {
    const s = new FakeSource();
    sources.push(s);
    return s;
  }
  decodeAudioData(): Promise<{ duration: number }> {
    return Promise.resolve({ duration: 2.6 });
  }
  addEventListener(): void {}
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

const g = globalThis as unknown as Record<string, unknown>;
const saved: Record<string, unknown> = {};
const KEYS = ['document', 'window', 'Audio', 'fetch'];

beforeEach(() => {
  sources.length = 0;
  for (const k of KEYS) saved[k] = g[k];
  g.document = { createElement: () => ({ canPlayType: () => 'probably' }) };
  g.window = { AudioContext: FakeCtx };
  g.Audio = class {
    loop = false;
    preload = '';
    volume = 1;
    paused = true;
    src = '';
    addEventListener(): void {}
    pause(): void {}
    play(): Promise<void> {
      return Promise.resolve();
    }
  };
  g.fetch = vi.fn(() => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }));
});
afterEach(() => {
  for (const k of KEYS) g[k] = saved[k];
});

async function ready(): Promise<AudioEngine> {
  const e = new AudioEngine({ cfg: config.audio, url: (k, n, f) => `${k}/${n}.${f}`, onLoading: () => undefined });
  await e.loadAfterReady();
  (e as unknown as { onGesture(): void }).onGesture();
  await new Promise((r) => setTimeout(r, 0)); // декодирование
  return e;
}

describe('движок звука: тишина', () => {
  it('в тишине эффект не стартует', async () => {
    const e = await ready();
    e.setSilent(true);
    e.play('finale_glow', { gain: 0.5 });
    expect(sources).toHaveLength(0);
  });

  it('финал, начатый до рекламы, обрывается с тишиной и не доигрывается после неё', async () => {
    const e = await ready();
    e.play('finale_glow', { gain: 0.5 });
    expect(sources).toHaveLength(1);
    expect(sources[0]!.started && !sources[0]!.stopped).toBe(true);
    e.setSilent(true); // реклама, пауза, скрытая вкладка
    expect(sources[0]!.stopped).toBe(true);
    e.setSilent(false); // реклама закрыта
    expect(sources).toHaveLength(1); // нового запуска нет, старый не продолжен
    e.play('book_knock_1', { gain: 0.6 });
    expect(sources).toHaveLength(2); // обычные эффекты снова звучат
  });
});
