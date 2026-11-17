import { markGoalSeen, markTutorialDone, recordResult, setCollection, setMuted, starsOf, type SaveData } from '../domain/save';
import type { SaveScheduler } from './saveScheduler';

/**
 * Профиль игрока в памяти поверх SaveScheduler. Запись — только на ключевые события:
 * результат уровня, розыгрыш редкого, смена настроек, конец обучения (и баннер цели — тот же «seenGoals», вместе с ближайшим событием).
 */
export class Profile {
  constructor(private data: SaveData, private readonly saves: SaveScheduler) {}

  get save(): SaveData {
    return this.data;
  }
  stars = (level: number): number => starsOf(this.data, level);

  result(level: number, stars: number): Promise<void> {
    return this.key(recordResult(this.data, level, stars));
  }
  roll(c: { owned: string[]; pity: number }): Promise<void> {
    return this.key(setCollection(this.data, c));
  }
  muted(on: boolean): Promise<void> {
    return this.key(setMuted(this.data, on));
  }
  tutorialDone(): Promise<void> {
    return this.key(markTutorialDone(this.data));
  }
  /** Баннер цели показан: в состоянии сразу, на диск — вместе с ближайшей записью или автосейвом. */
  goalSeen(goal: string): void {
    this.data = markGoalSeen(this.data, goal);
    this.saves.update(this.data);
  }

  private key(next: SaveData): Promise<void> {
    this.data = next;
    return this.saves.keyEvent(next);
  }
}
