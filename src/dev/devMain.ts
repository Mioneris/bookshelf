import type { Game } from '../app/game';
import type { Play } from '../app/play';
import { Panel } from './panel';

/** Панель замеров (?fps=1) — только dev и build:measure. Уровень (?level=N) выбирает main. */
export async function setupDev(game: Game, o: { setDevSide: (v: number) => void; q: URLSearchParams; play: Play }): Promise<void> {
  const level = Number(o.q.get('level') ?? 1);
  if (o.q.get('fps') === '1') {
    const panel = new Panel(game, { setDevSide: o.setDevSide, initialLevel: level, play: o.play });
    (window as unknown as { __panel: Panel }).__panel = panel;
  }
}
