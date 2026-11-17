// Сейв как данные (spec «Сохранения»). Один ключ `save`, JSON с schemaVersion. Хранилище — порт, не здесь.
export interface SaveData {
  schemaVersion: number;
  progress: { levels: Record<string, { stars: number }>; tutorialDone: boolean; seenGoals: string[] };
  collection: { owned: string[]; pity: number };
  settings: { muted: boolean };
}

export const SAVE_VERSION = 1;

export const newSave = (): SaveData => ({
  schemaVersion: SAVE_VERSION,
  progress: { levels: {}, tutorialDone: false, seenGoals: [] },
  collection: { owned: [], pity: 0 },
  settings: { muted: false },
});

type Raw = Record<string, unknown>;
/** Ступень миграции: данные версии v → версии v + 1. */
export type Migration = (data: Raw) => Raw;
export const MIGRATIONS: Record<number, Migration> = {};

const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Цепочка миграций от версии данных до target. Нет ступени — данные считаются негодными (null). */
export function migrate(data: Raw, migrations: Record<number, Migration>, target: number): Raw | null {
  let cur = data;
  let v = typeof cur['schemaVersion'] === 'number' ? (cur['schemaVersion'] as number) : 1;
  while (v < target) {
    const step = migrations[v];
    if (!step) return null;
    cur = { ...step(cur), schemaVersion: v + 1 };
    v++;
  }
  return cur;
}

/** Приводит данные к SaveData: недостающие необязательные поля берутся по умолчанию. */
function normalize(d: Raw): SaveData {
  const s = newSave();
  const p = isObj(d['progress']) ? d['progress'] : {};
  if (isObj(p['levels'])) {
    for (const [id, v] of Object.entries(p['levels'])) {
      const st = isObj(v) ? v['stars'] : undefined;
      if (typeof st === 'number' && st >= 0 && st <= 3) s.progress.levels[id] = { stars: Math.floor(st) };
    }
  }
  if (typeof p['tutorialDone'] === 'boolean') s.progress.tutorialDone = p['tutorialDone'];
  if (Array.isArray(p['seenGoals'])) s.progress.seenGoals = p['seenGoals'].filter((x): x is string => typeof x === 'string');
  const c = isObj(d['collection']) ? d['collection'] : {};
  if (Array.isArray(c['owned'])) s.collection.owned = [...new Set(c['owned'].filter((x): x is string => typeof x === 'string'))];
  if (typeof c['pity'] === 'number' && c['pity'] >= 0) s.collection.pity = Math.floor(c['pity']);
  const st = isObj(d['settings']) ? d['settings'] : {};
  if (typeof st['muted'] === 'boolean') s.settings.muted = st['muted'];
  return s;
}

/** Разбор строки хранилища. Нет ключа, битый JSON или негодная версия — новый игрок. */
export function parseSave(raw: unknown, migrations: Record<number, Migration> = MIGRATIONS, target: number = SAVE_VERSION): SaveData {
  const fresh = (): SaveData => ({ ...newSave(), schemaVersion: target });
  if (typeof raw !== 'string' || raw === '') return fresh();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return fresh();
  }
  if (!isObj(data)) return fresh();
  const moved = migrate(data, migrations, target);
  return moved ? { ...normalize(moved), schemaVersion: target } : fresh();
}

export const serializeSave = (s: SaveData): string => JSON.stringify(s);

/** Лучший результат: звёзды уровня не уменьшаются. */
export function recordResult(s: SaveData, level: number, stars: number): SaveData {
  const prev = s.progress.levels[String(level)]?.stars ?? 0;
  return { ...s, progress: { ...s.progress, levels: { ...s.progress.levels, [String(level)]: { stars: Math.max(prev, stars) } } } };
}

export const markTutorialDone = (s: SaveData): SaveData => (s.progress.tutorialDone ? s : { ...s, progress: { ...s.progress, tutorialDone: true } });

/** Цель показана баннером: запоминается навсегда (seenGoals без повторов). */
export const markGoalSeen = (s: SaveData, goal: string): SaveData =>
  s.progress.seenGoals.includes(goal) ? s : { ...s, progress: { ...s.progress, seenGoals: [...s.progress.seenGoals, goal] } };

export const setMuted = (s: SaveData, muted: boolean): SaveData => (s.settings.muted === muted ? s : { ...s, settings: { ...s.settings, muted } });

/** Итог розыгрыша редкого: новые owned и pity. */
export const setCollection = (s: SaveData, c: { owned: string[]; pity: number }): SaveData => ({ ...s, collection: { owned: [...c.owned], pity: c.pity } });

export const starsOf = (s: SaveData, level: number): number => s.progress.levels[String(level)]?.stars ?? 0;
