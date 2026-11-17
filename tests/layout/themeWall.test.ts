import { describe, expect, it } from 'vitest';
import { style } from '../../src/data/style';

describe('стена тем (регресс pageerror в Stage.updateWallRepeat)', () => {
  it('тема с рисунком имеет файл и размер плитки, plain — без них', () => {
    for (const [id, t] of Object.entries(style.themes)) {
      if (typeof t !== 'object') continue;
      const th = t as { wall_pattern: string; wall_file?: string; wall_tile_px?: [number, number] };
      if (th.wall_pattern === 'plain') continue;
      expect(th.wall_file, id).toBeTruthy();
      expect(th.wall_tile_px?.length, id).toBe(2);
    }
    // plain-тема существует: именно на ней гонка загрузки текстуры давала undefined
    expect(Object.values(style.themes).filter((t) => typeof t === 'object').some((t) => (t as { wall_pattern: string }).wall_pattern === 'plain')).toBe(true);
  });
});
