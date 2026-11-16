import configJson from '../../config.json';

export interface KindCfg {
  cover_ratio: number;
  w_u: number | number[];
  hgt: number[];
}
export interface GoalCfg {
  id: 'color' | 'height' | 'cozy';
  dir?: 'asc' | 'desc';
  scope?: 'all' | 'tier';
}
export interface LevelCfg {
  id: number;
  theme: 'wood' | 'study' | 'kids';
  tiers: number;
  books: number;
  items: number;
  mags: number;
  comics: number;
  hues: number;
  hgt: number;
  aligned?: boolean;
  goals: GoalCfg[];
  stars: Record<string, number>[];
}
export interface Config {
  version: number;
  geometry: {
    thickness_u: number[];
    height_classes: number;
    tier_cap_u: number;
    fill_max: number;
    hue_ranks: number;
  };
  kinds: { book: KindCfg; mag: KindCfg; comic: KindCfg };
  shake: { fall_ms: number };
  physics: {
    engine: string;
    hz: number;
    m_per_u: number;
    solver_iters: number;
    ccd: boolean;
    lin_damping: number;
    ang_damping: number;
  };
  items: { list: { id: string; w_u: number }[] };
  tray: { depth_u: number; wall_u: number; release_wait_ms: number; freeze_ms: number };
  levels: LevelCfg[];
}

/** Типизированная читалка `config.json`. Числа живут в файле, не в коде. */
export const config = configJson as unknown as Config;
