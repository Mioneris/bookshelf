import { describe, expect, it } from 'vitest';
import { config } from '../../src/data/config';
import { style } from '../../src/data/style';
import { FallModeLatch, fallModeFor, shakeEnvelope, shelfZ, stuckOnShelf, type ShelfShakeParams } from '../../src/physics/shelfShake';

const P: ShelfShakeParams = { ...style.motion.shake, ...config.shake, px_per_u: style.geometry.px_per_u };

describe('качка по z', () => {
  it('до начала и после окна — 0; огибающая ограничена 1', () => {
    expect(Math.abs(shelfZ(0, P))).toBe(0);
    expect(Math.abs(shelfZ(P.duration_ms, P))).toBe(0);
    expect(Math.abs(shelfZ(P.duration_ms + 500, P))).toBe(0);
    for (let t = 0; t < P.duration_ms; t += 5) expect(shakeEnvelope(t, P.duration_ms)).toBeLessThanOrEqual(1);
  });
  it('значения: четверть периода при k_saw — sin θ − k sin 2θ', () => {
    const t = P.z_period_ms / 4; // θ = π/2: sin = 1, sin 2θ = 0
    const expected = (P.z_amp_px / P.px_per_u) * shakeEnvelope(t, P.duration_ms) * 1 * P.z_dir;
    expect(shelfZ(t, P)).toBeCloseTo(expected, 9);
  });
  it('«пила»: за период смещение назад короче по времени, чем вперёд (быстрый ход назад)', () => {
    const t0 = 300; // середина окна, огибающая ≈ постоянна на периоде
    let neg = 0;
    let n = 0;
    for (let dt = 0; dt < P.z_period_ms; dt++, n++) if (shelfZ(t0 + dt, P) * P.z_dir < 0) neg++;
    expect(neg).toBeGreaterThan(0);
    expect(neg).not.toBe(n / 2); // несимметрична
  });
  it('z_dir меняет знак', () => {
    expect(shelfZ(40, { ...P, z_dir: -1 })).toBeCloseTo(-shelfZ(40, { ...P, z_dir: 1 }), 9);
  });
});

describe('страховка B: предикат', () => {
  const base = { y: 50, floorY: 40, z: 20, boardFrontZ: 69, halfZ: 16 };
  it('над полом — застрял', () => expect(stuckOnShelf(base)).toBe(true));
  it('ниже пола и далеко за кромкой — ушёл сам', () => expect(stuckOnShelf({ ...base, y: 10, z: 100 })).toBe(false));
  it('на кромке (центр у края) — застрял, даже если ниже пола', () => expect(stuckOnShelf({ ...base, y: 30, z: 60 })).toBe(true));
});

describe('режим падения и поворот', () => {
  it('портрет — падение, ландшафт — B', () => {
    expect(fallModeFor('portrait')).toBe('fall');
    expect(fallModeFor('landscape')).toBe('rule_b');
  });
  it('начало → поворот → конец: режим не меняется до конца', () => {
    const l = new FallModeLatch();
    l.begin('portrait');
    // поворот: слой приложения вызывает begin только при новой встряске, current не пересчитывается
    expect(l.current).toBe('fall');
    l.end();
    expect(l.current).toBeNull();
    l.begin('landscape');
    expect(l.current).toBe('rule_b');
  });
});
