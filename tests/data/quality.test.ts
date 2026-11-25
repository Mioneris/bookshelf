import { describe, expect, it } from 'vitest';
import { QUALITY, QualityGovernor } from '../../src/scene/quality';

function run(g: QualityGovernor, fps: number, ms: number): (string | null)[] {
  const out: (string | null)[] = [];
  for (let t = 0; t < ms; t += 1000 / fps) out.push(g.frame(1000 / fps));
  return out;
}

describe('автоснижение профиля', () => {
  it('числа читаются из config.json → quality.* и равны прежним предварительным', () => {
    expect(QUALITY).toEqual({ fpsThreshold: 40, warmupMs: 8000, windowMs: 3000, badWindowsInRow: 2 });
  });
  it('в прогрев не снижает', () => {
    const g = new QualityGovernor();
    run(g, 10, QUALITY.warmupMs - 100);
    expect(g.profile).toBe('full');
  });
  it('плохой к/с дважды подряд — шаг вниз, обратно не поднимается', () => {
    const g = new QualityGovernor();
    run(g, 10, QUALITY.warmupMs + QUALITY.windowMs * 2 + 200);
    expect(g.profile).toBe('lite');
    run(g, 60, 20000);
    expect(g.profile).toBe('lite');
  });
  it('одно плохое окно среди хороших не снижает', () => {
    const g = new QualityGovernor();
    run(g, 60, QUALITY.warmupMs + 100);
    run(g, 10, QUALITY.windowMs);
    run(g, 60, QUALITY.windowMs * 3);
    expect(g.profile).toBe('full');
  });
  it('доходит до off и не ниже', () => {
    const g = new QualityGovernor();
    run(g, 5, 120000);
    expect(g.profile).toBe('off');
    expect(g.log.length).toBe(2);
  });
});
