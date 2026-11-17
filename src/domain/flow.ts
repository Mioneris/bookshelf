// Поток экранов: чистая машина состояний (без three, Rapier и DOM). Правила — spec «Экраны и флоу», допущения 28 и 33.
// Эффекты возвращаются списком: сцены и сервисы выполняет оболочка (src/app), здесь только решения.

export type Screen = 'boot' | 'loading' | 'game' | 'result' | 'menu' | 'collection' | 'allDone';
export type Overlay = 'none' | 'pause' | 'confirm_restart' | 'confirm_menu' | 'zoom';

export interface FlowState {
  screen: Screen;
  overlay: Overlay;
  /** уровень в игре или на результате */
  level: number;
  /** id издания, открытого крупно */
  zoom: string | null;
}

/** Что нужно знать машине о прогрессе (из сейва) и данных. */
export interface FlowProgress {
  /** звёзды по лучшему результату: номер уровня → 0..3 */
  stars: (level: number) => number;
  levelCount: number;
  passStar: number;
}

export type Cmd =
  | { t: 'loaded' }
  | { t: 'play' }
  | { t: 'pick'; level: number }
  | { t: 'finished'; level: number; stars: number }
  | { t: 'next' }
  | { t: 'again' }
  | { t: 'toMenu' }
  | { t: 'pause' }
  | { t: 'resume' }
  | { t: 'restart' }
  | { t: 'toMenuFromPause' }
  | { t: 'confirm' }
  | { t: 'back' }
  | { t: 'collection' }
  | { t: 'zoom'; id: string }
  | { t: 'closeZoom' };

export type Effect =
  | { k: 'startLevel'; level: number }
  | { k: 'restartLevel' }
  | { k: 'leaveLevel' };

export interface Step {
  state: FlowState;
  effects: Effect[];
}

export const initialFlow = (): FlowState => ({ screen: 'boot', overlay: 'none', level: 1, zoom: null });

/** Уровень открыт: первый или предыдущий пройден (stars ≥ pass_star). */
export const isOpen = (level: number, p: FlowProgress): boolean => level >= 1 && level <= p.levelCount && (level === 1 || p.stars(level - 1) >= p.passStar);

/** Первый пустой профиль: ни одного результата. */
export const isFreshPlayer = (p: FlowProgress): boolean => {
  for (let l = 1; l <= p.levelCount; l++) if (p.stars(l) > 0) return false;
  return true;
};

/** «Играть» = первый непройденный открытый уровень; если пройдено всё — уровень 1 (решено Ильясом 17.11.2026, spec «Экраны и флоу» п. 1). */
export function playLevel(p: FlowProgress): number {
  for (let l = 1; l <= p.levelCount; l++) if (isOpen(l, p) && p.stars(l) < p.passStar) return l;
  return 1;
}

const same = (s: FlowState): Step => ({ state: s, effects: [] });
const to = (s: FlowState, patch: Partial<FlowState>, effects: Effect[] = []): Step => ({ state: { ...s, ...patch }, effects });

/** Один шаг машины. Недопустимая команда в текущем состоянии игнорируется. */
export function step(s: FlowState, cmd: Cmd, p: FlowProgress): Step {
  const idle = s.overlay === 'none';
  switch (cmd.t) {
    case 'loaded': {
      if (s.screen !== 'loading' && s.screen !== 'boot') return same(s);
      if (isFreshPlayer(p)) return to(s, { screen: 'game', overlay: 'none', level: 1 }, [{ k: 'startLevel', level: 1 }]);
      return to(s, { screen: 'menu', overlay: 'none' });
    }
    case 'play': {
      if (!(s.screen === 'menu' || s.screen === 'collection') || !idle) return same(s);
      const level = playLevel(p);
      return to(s, { screen: 'game', level }, [{ k: 'startLevel', level }]);
    }
    case 'pick': {
      if (s.screen !== 'menu' || !isOpen(cmd.level, p)) return same(s);
      return to(s, { screen: 'game', level: cmd.level }, [{ k: 'startLevel', level: cmd.level }]);
    }
    case 'finished':
      if (s.screen !== 'game' || !idle) return same(s);
      return to(s, { screen: 'result', level: cmd.level });
    case 'next': {
      if (s.screen !== 'result' || p.stars(s.level) < p.passStar) return same(s);
      if (s.level >= p.levelCount) return to(s, { screen: 'allDone' });
      return to(s, { screen: 'game', level: s.level + 1 }, [{ k: 'startLevel', level: s.level + 1 }]);
    }
    case 'again':
      if (s.screen !== 'result') return same(s);
      return to(s, { screen: 'game' }, [{ k: 'restartLevel' }]);
    case 'toMenu':
      if (s.screen !== 'result' && s.screen !== 'allDone') return same(s);
      return to(s, { screen: 'menu' }, [{ k: 'leaveLevel' }]);
    case 'pause':
      if (s.screen !== 'game' || !idle) return same(s);
      return to(s, { overlay: 'pause' });
    case 'resume':
      if (s.overlay !== 'pause') return same(s);
      return to(s, { overlay: 'none' });
    case 'restart':
      if (s.overlay !== 'pause') return same(s);
      return to(s, { overlay: 'confirm_restart' });
    case 'toMenuFromPause':
      if (s.overlay !== 'pause') return same(s);
      return to(s, { overlay: 'confirm_menu' });
    case 'confirm':
      if (s.overlay === 'confirm_restart') return to(s, { overlay: 'none' }, [{ k: 'restartLevel' }]);
      if (s.overlay === 'confirm_menu') return to(s, { screen: 'menu', overlay: 'none' }, [{ k: 'leaveLevel' }]);
      return same(s);
    case 'back':
      if (s.overlay === 'confirm_restart' || s.overlay === 'confirm_menu') return to(s, { overlay: 'pause' });
      if (s.screen === 'collection' && idle) return to(s, { screen: 'menu' });
      return same(s);
    case 'collection':
      if (s.screen !== 'menu' || !idle) return same(s);
      return to(s, { screen: 'collection' });
    case 'zoom':
      if (s.screen !== 'collection' || !idle) return same(s);
      return to(s, { overlay: 'zoom', zoom: cmd.id });
    case 'closeZoom':
      if (s.overlay !== 'zoom') return same(s);
      return to(s, { overlay: 'none', zoom: null });
  }
}

/**
 * Где показывается interstitial (spec «Монетизация»): выход с результата («Дальше», «Ещё раз», «В меню») — ad_result;
 * выход из паузы в меню (подтверждение) — ad_pause_menu. Команда, которая ничего не меняет, рекламы не вызывает;
 * во время игры, перетаскивания и розыгрыша рекламы нет. Частоту решает платформа.
 */
export function interstitialFor(s: FlowState, cmd: Cmd, p: FlowProgress): 'ad_result' | 'ad_pause_menu' | null {
  if (step(s, cmd, p).state === s) return null;
  if (s.screen === 'result' && (cmd.t === 'next' || cmd.t === 'again' || cmd.t === 'toMenu')) return 'ad_result';
  if (cmd.t === 'confirm' && s.overlay === 'confirm_menu') return 'ad_pause_menu';
  return null;
}

/** Платформенная пауза и реклама ведут не через машину: экраны стоят, ввод закрыт (PauseGate). */
export class Flow {
  state: FlowState = initialFlow();
  constructor(private readonly progress: FlowProgress) {}
  /** Выполняет команду и возвращает эффекты для оболочки. */
  send(cmd: Cmd): Effect[] {
    const r = step(this.state, cmd, this.progress);
    this.state = r.state;
    return r.effects;
  }
  /** boot → loading: загрузка началась. */
  startLoading(): void {
    if (this.state.screen === 'boot') this.state = { ...this.state, screen: 'loading' };
  }
}
