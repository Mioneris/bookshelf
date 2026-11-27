// Звуковой движок: музыка — один поток <audio loop>, эффекты — буферы Web Audio. Только файлы из assets/audio (config.json → audio).
// Старт без звука: ни AudioContext, ни play() до первого касания (autoplay); тишина по VolumeController (setSilent).
// Любой сбой (нет файла, нет декодера, отказ play) — тишина без ошибок в консоли.

export interface AudioConfig {
  music: string;
  formats: string[];
  sfx: string[];
  music_gain: number;
  sfx_gain: number;
  /** длительность голоса эффекта, пока файл не декодирован, мс (config.json → audio) */
  fallback_effect_ms: number;
}

export interface AudioEngineDeps {
  cfg: AudioConfig;
  /** адрес файла: kind music/sfx, имя без расширения, расширение */
  url: (kind: 'music' | 'sfx', name: string, format: string) => string;
  /** поздняя загрузка: пара in_game_loading_started / in_game_loading_stopped */
  onLoading: (active: boolean) => void;
}

const MIME: Record<string, string> = { ogg: 'audio/ogg; codecs="vorbis"', mp3: 'audio/mpeg' };

interface WindowWithWebkit {
  AudioContext?: typeof AudioContext;
  webkitAudioContext?: typeof AudioContext;
}

export class AudioEngine {
  private silent = false;
  private gestured = false;
  private ready = false;
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private music: HTMLAudioElement | null = null;
  private readonly bytes = new Map<string, ArrayBuffer>();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly format: string | null;
  private fetching: Promise<void> | null = null;
  private detach: (() => void) | null = null;
  /** звучащие эффекты: при тишине обрываются, чтобы после рекламы или паузы не доигрывать старое */
  private readonly live = new Set<AudioBufferSourceNode>();

  constructor(private readonly d: AudioEngineDeps) {
    this.format = this.pickFormat();
  }

  private pickFormat(): string | null {
    try {
      const probe = document.createElement('audio');
      for (const f of this.d.cfg.formats) if (MIME[f] && probe.canPlayType(MIME[f]!) !== '') return f;
    } catch {
      /* нет аудио в окружении */
    }
    return null;
  }

  /** Слушать жесты окна: звук разблокируется первым касанием. */
  attach(target: Window): void {
    const h = (): void => this.onGesture();
    const evs = ['pointerdown', 'pointerup', 'touchend', 'keydown'];
    for (const e of evs) target.addEventListener(e, h, { capture: true, passive: true });
    this.detach = () => evs.forEach((e) => target.removeEventListener(e, h, { capture: true }));
  }

  dispose(): void {
    this.detach?.();
    this.music?.pause();
    void this.ctx?.close().catch(() => undefined);
  }

  /** Состояние из VolumeController: true — тишина (mute игрока, платформа, реклама, скрытая вкладка). */
  setSilent(silent: boolean): void {
    this.silent = silent;
    if (silent) {
      this.stopEffects();
      this.music?.pause();
      void this.ctx?.suspend().catch(() => undefined);
    } else this.tryStart();
  }

  /** Оборвать звучащие эффекты (тишина, пауза): не доигрываются. */
  stopEffects(): void {
    for (const src of [...this.live]) {
      try {
        src.stop();
      } catch {
        /* уже остановлен */
      }
    }
    this.live.clear();
  }

  /** Загрузить файлы (после game_ready): байты — сразу, декодирование — после первого касания. */
  loadAfterReady(): Promise<void> {
    this.ready = true;
    if (!this.format) return Promise.resolve();
    this.fetching ??= this.fetchAll();
    this.tryStart();
    return this.fetching;
  }

  private async fetchAll(): Promise<void> {
    this.d.onLoading(true);
    try {
      await Promise.all(
        this.d.cfg.sfx.map(async (name) => {
          try {
            const r = await fetch(this.d.url('sfx', name, this.format!));
            if (r.ok) this.bytes.set(name, await r.arrayBuffer());
          } catch {
            /* без файла — тишина */
          }
        }),
      );
    } finally {
      this.d.onLoading(false);
    }
    this.decodePending();
  }

  private onGesture(): void {
    this.gestured = true;
    this.tryStart();
  }

  private tryStart(): void {
    if (!this.gestured || !this.ready || this.silent || !this.format) return;
    try {
      if (!this.ctx) {
        const w = window as unknown as WindowWithWebkit;
        const C = w.AudioContext ?? w.webkitAudioContext;
        if (!C) return;
        this.ctx = new C();
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.d.cfg.sfx_gain;
        this.sfxGain.connect(this.ctx.destination);
        this.ctx.addEventListener('statechange', () => {
          // iOS: контекст уходит в interrupted после сворачивания; вернём при ближайшей возможности
          if (this.ctx && this.ctx.state !== 'running' && !this.silent && this.gestured) void this.ctx.resume().catch(() => undefined);
        });
      }
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
      this.decodePending();
      this.startMusic();
    } catch {
      /* звук недоступен — тишина */
    }
  }

  private startMusic(): void {
    if (!this.music) {
      const a = new Audio();
      a.loop = true;
      a.preload = 'auto';
      a.volume = Math.min(1, Math.max(0, this.d.cfg.music_gain));
      a.addEventListener('error', () => undefined);
      a.src = this.d.url('music', this.d.cfg.music, this.format!);
      this.music = a;
    }
    if (this.music.paused) void this.music.play().catch(() => undefined);
  }

  private decodePending(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const [name, buf] of [...this.bytes]) {
      this.bytes.delete(name);
      try {
        // копия: у части браузеров decodeAudioData забирает буфер
        void ctx.decodeAudioData(buf.slice(0)).then((b) => this.buffers.set(name, b), () => undefined);
      } catch {
        /* не декодируется — тишина */
      }
    }
  }

  /** Длительность эффекта, мс (пока не декодирован — audio.fallback_effect_ms). */
  durationMs(name: string): number {
    const b = this.buffers.get(name);
    return b ? b.duration * 1000 : this.d.cfg.fallback_effect_ms;
  }

  /** Сыграть эффект. Нет контекста, тишина или файл не готов — ничего. */
  play(name: string, o: { gain?: number; rate?: number } = {}): void {
    const ctx = this.ctx;
    const buf = this.buffers.get(name);
    if (this.silent || !ctx || !buf || !this.sfxGain || ctx.state !== 'running') return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      if (o.rate) src.playbackRate.value = o.rate;
      const g = ctx.createGain();
      g.gain.value = o.gain ?? 1;
      src.connect(g).connect(this.sfxGain);
      this.live.add(src);
      src.addEventListener('ended', () => {
        this.live.delete(src);
        g.disconnect();
      });
      src.start();
    } catch {
      /* без звука */
    }
  }
}
