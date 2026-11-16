import { parseSave, serializeSave, type SaveData } from '../domain/save';
import type { StoragePort } from './ports';

export const SAVE_KEY = 'save';

export interface SaveSchedulerOptions {
  storage: StoragePort;
  autosaveSec: number;
  log?: (msg: string) => void;
}

/**
 * Один ключ `save`, одно чтение на старте, склейка записи, flush на ключевых событиях.
 * Под открытым окном рекламы и автосейв, и ключевые события не пишут: запись откладывается до unblock().
 * Одинаковый JSON дважды не пишется. Сейв детерминирован (без меток времени).
 */
export class SaveScheduler {
  private pending: string | null = null;
  private lastWritten: string | null = null;
  private blocked = false;
  private loaded = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private inflight: Promise<void> = Promise.resolve();
  writes = 0;
  reads = 0;

  constructor(private readonly o: SaveSchedulerOptions) {}

  /** Единственное чтение. Битый JSON — новый игрок плюс запись в консоль. */
  async load(): Promise<SaveData> {
    if (this.loaded) throw new Error('SaveScheduler.load вызван второй раз');
    this.loaded = true;
    this.reads++;
    let raw: string | null = null;
    try {
      raw = await this.o.storage.get(SAVE_KEY);
    } catch (e) {
      this.o.log?.(`[save] чтение не удалось: ${String(e)}`);
    }
    const data = parseSave(raw);
    if (raw && JSON.stringify(data) === JSON.stringify(parseSave(null)) && !isValidJson(raw)) this.o.log?.('[save] битый JSON — новый игрок');
    this.lastWritten = raw ?? null;
    return data;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.flush(), this.o.autosaveSec * 1000);
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Новое состояние: запишется при автосейве или flush. */
  update(data: SaveData): void {
    this.pending = serializeSave(data);
  }
  /** Ключевое событие: результат уровня, розыгрыш, настройки, обучение. */
  keyEvent(data: SaveData): Promise<void> {
    this.update(data);
    return this.flush();
  }

  setBlocked(on: boolean): void {
    this.blocked = on;
    if (!on) void this.flush();
  }

  flush(): Promise<void> {
    this.inflight = this.inflight.then(() => this.write());
    return this.inflight;
  }

  private async write(): Promise<void> {
    if (this.blocked || this.pending === null || this.pending === this.lastWritten) return;
    const value = this.pending;
    try {
      await this.o.storage.set(SAVE_KEY, value);
      this.lastWritten = value;
      if (this.pending === value) this.pending = null;
      this.writes++;
    } catch (e) {
      this.o.log?.(`[save] запись не удалась: ${String(e)}`);
    }
  }
}

function isValidJson(s: string): boolean {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}
