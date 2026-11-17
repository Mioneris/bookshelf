import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newSave } from '../../src/domain/save';
import { Profile } from '../../src/platform/profile';
import { FakeStorage } from '../../src/platform/fakes';
import { SaveScheduler } from '../../src/platform/saveScheduler';
import { boot } from './harness';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => vi.useRealTimers());
const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

const mk = (raw?: string) => {
  const storage = new FakeStorage();
  if (raw !== undefined) void storage.set('save', raw);
  const saves = new SaveScheduler({ storage, autosaveSec: 20, log: () => undefined });
  return { storage, saves };
};

describe('профиль: ключевые события → сейв', () => {
  it('результат, розыгрыш, настройки, обучение — по записи на событие; перечитывается тем же', async () => {
    const { storage, saves } = mk();
    const p = new Profile(await saves.load(), saves);
    await p.result(1, 2);
    await p.roll({ owned: ['wood_1'], pity: 0 });
    await p.muted(true);
    await p.tutorialDone();
    expect(saves.writes).toBe(4);
    const again = new SaveScheduler({ storage, autosaveSec: 20, log: () => undefined });
    const d = await again.load();
    expect(d.progress.levels['1']).toEqual({ stars: 2 });
    expect(d.collection.owned).toEqual(['wood_1']);
    expect(d.settings.muted).toBe(true);
    expect(d.progress.tutorialDone).toBe(true);
  });
  it('звёзды по лучшему результату; повтор без изменений ничего не пишет', async () => {
    const { saves } = mk();
    const p = new Profile(await saves.load(), saves);
    await p.result(3, 3);
    await p.result(3, 1);
    expect(p.stars(3)).toBe(3);
    expect(saves.writes).toBe(1);
    await p.tutorialDone();
    await p.tutorialDone();
    expect(saves.writes).toBe(2);
  });
  it('баннер цели: в состоянии сразу, на диск — с ближайшей записью, без дублей', async () => {
    const { saves } = mk();
    const p = new Profile(await saves.load(), saves);
    p.goalSeen('height');
    p.goalSeen('height');
    expect(p.save.progress.seenGoals).toEqual(['height']);
    expect(saves.writes).toBe(0);
    await p.result(2, 1);
    expect(saves.writes).toBe(1);
  });
  it('битый JSON и пустой ключ — новый игрок', async () => {
    for (const raw of ['{oops', '', '[]']) {
      const { saves } = mk(raw);
      expect(await saves.load()).toEqual(newSave());
    }
    expect(await mk().saves.load()).toEqual(newSave());
  });
  it('скрытие страницы во время результата: прогресс сохранён один раз', async () => {
    const h = boot();
    const p = new Profile(await h.saves.load(), h.saves);
    h.saves.update({ ...p.save }); // состояние до результата
    await h.saves.flush();
    h.bridge.storageSets.length = 0;
    void p.result(1, 3); // результат уровня — ключевое событие
    h.bridge.visibility('hidden'); // страница скрыта в тот же момент
    await flush();
    await flush();
    expect(h.bridge.storageSets).toHaveLength(1);
    h.bridge.visibility('visible');
    await flush();
    expect(h.bridge.storageSets).toHaveLength(1);
  });
});
