import type { Game } from '../app/game';
import { makeDevSet } from './devSet';

export async function setupDev(game: Game, _o: { setDevSide: (v: number) => void; q: URLSearchParams }): Promise<void> {
  const level = Number(_o.q.get('level') ?? 15);
  const set = makeDevSet(game.lib, level, 1);
  game.setTiers(set.tiers);
  game.setItems(set.specs, set.slots);
}
