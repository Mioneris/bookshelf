import cfgJson from '../../config.json';
import styleJson from '../../assets/style.json';
import type { DomainConfig, Item, LevelCfg, Shelf } from '../../src/domain/types';

export const cfg = cfgJson as unknown as DomainConfig;
export const levels = cfgJson.levels as unknown as LevelCfg[];
export const families = styleJson.theme_families as unknown as Record<string, string[]>;
export const familyKeys = Object.keys(families).filter((k) => k !== 'note');

export type Vec = [number, number, number];
/** Расстановка приложения B → Shelf. [−1, −1, w] — мелочь. */
export function shelfFrom(tiers: Vec[][], kinds?: string[][]): Shelf {
  let id = 0;
  return tiers.map((t, ti) => {
    let k = 0;
    return t.map(([hue, hgt, w]): Item => {
      if (hue < 0) return { id: id++, kind: 'item', hue, hgt, w, ref: 'x' };
      const kind = (kinds?.[ti]?.[k++] ?? 'book') as Item['kind'];
      return { id: id++, kind, hue, hgt, w };
    });
  });
}
