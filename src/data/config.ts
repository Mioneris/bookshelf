import configJson from '../../config.json';
import type { ReleaseRule } from '../physics/tray';
import type { HeapAudioConfig } from '../audio/heapVoices';
import type { AudioConfig } from '../audio/engine';
import type { CueConfig } from '../audio/cues';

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
/** spec «Стыки: живой отклик»: after — светятся верные стыки поставленных предметов, off — нет. */
export interface JunctionCfg {
  show: 'after' | 'off';
  from_level: number;
  cozy_steps_max: number;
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
  cozy: { w_color: number; w_height: number; w_fill: number };
  rare: { p_by_star: Record<string, number>; pity_step: number; p_cap: number; double_mult: number; editions_per_family: number; first_guaranteed: boolean };
  hint: { charges: number; source: string };
  /** Ф3н (config v16): отклик стыков, spec «Стыки: живой отклик» */
  junction: JunctionCfg;
  progress: { pass_star: number };
  shake: { fall_ms: number; accel_ms2: number; peaks: number; window_ms: number; cooldown_ms: number; z_amp_px: number; z_period_ms: number; z_saw_k: number; z_dir: 1 | -1 };
  input: { snap_ms: number; reject_ms: number; pick_min_u: number };
  physics: {
    engine: string;
    hz: number;
    m_per_u: number;
    solver_iters: number;
    ccd: boolean;
    length_unit: number;
    lin_damping: number;
    ang_damping: number;
  };
  items: { list: { id: string; w_u: number }[] };
  tray: { depth_u: number; wall_u: number; z_offset_u: number; back_h_u: number; release_wait_ms: number; freeze_ms: number; release: ReleaseRule; slide: { trigger: 'fall_ms' | 'sleep'; delay_ms: number } };
  levels: LevelCfg[];
  release: { maxArchiveBytes: number; shots: { burn_level: number; burn_max: number; contrast_min: number; diff_level: number } };
  ads: { lateRewardMs: number; skipFirstResultOfSession: boolean; noEventMs: number; openMs: number };
  save: { autosaveSec: number };
  analytics: { maxEventsPerMin: number };
  audio: AudioConfig & HeapAudioConfig & CueConfig;
  /** Ф2к (config v7): тайминги баннеров, мс */
  ui: { banner_ms: number; near_banner_ms: number; near_highlight_ms: number };
  /** Ф2к: рука обучения — период цикла, мс, и доля паузы в начале и конце */
  tutorial: { hand_period_ms: number; hand_pause: number };
  /** Ф3в (config v9): автоснижение профиля качества */
  quality: { fps_threshold: number; warmup_ms: number; window_ms: number; bad_windows: number };
}

/** Типизированная читалка `config.json`. Числа живут в файле, не в коде. */
export const config = configJson as unknown as Config;
