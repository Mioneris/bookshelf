import type { Game } from '../app/game';
import { makeDevSet } from './devSet';
import { Panel } from './panel';

/** Dev-набор и (при ?fps=1) панель замеров. Подключается только при __MEASURE__. */
export async function setupDev(game: Game, o: { setDevSide: (v: number) => void; q: URLSearchParams }): Promise<void> {
  const level = Number(o.q.get('level') ?? 15);
  if (o.q.get('fps') === '1') {
    const panel = new Panel(game, { setDevSide: o.setDevSide, initialLevel: level });
    panel.setLevel(level);
    (window as unknown as { __panel: Panel }).__panel = panel;
  } else {
    const set = makeDevSet(game.lib, level, 1);
    game.setTiers(set.tiers);
    game.setItems(set.specs, set.slots);
  }
}
