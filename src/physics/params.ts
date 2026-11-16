import { config } from '../data/config';
import { style } from '../data/style';
import type { PhysicsParams, Surfaces, TrayParams } from './tray';

/** Параметры физики из данных: physics.* и tray.* — config.json, ящик — render3d.tray, трение — motion.physics. */
export function physicsFromData(): { ph: PhysicsParams; tray: TrayParams; surf: Surfaces } {
  const p = config.physics;
  return {
    ph: { hz: p.hz, m_per_u: p.m_per_u, solver_iters: p.solver_iters, ccd: p.ccd, lin_damping: p.lin_damping, ang_damping: p.ang_damping, g: 9.81 },
    tray: {
      inner_w_u: style.render3d.tray.inner_w_u,
      rim_h_u: style.render3d.tray.rim_h_u,
      depth_u: config.tray.depth_u,
      wall_u: config.tray.wall_u,
      release_wait_ms: config.tray.release_wait_ms,
      freeze_ms: config.tray.freeze_ms,
      release: config.tray.release,
      length_unit: config.physics.length_unit,
    },
    surf: { falling: style.motion.physics.falling, tray: style.motion.physics.tray },
  };
}
