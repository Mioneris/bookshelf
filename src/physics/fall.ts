import { config } from '../data/config';
import { style } from '../data/style';
import { TierWorld, buildTierGeom, slotCenterZ, type TierGeom } from './tiers';
import { shelfXY, shelfZ, type ShelfShakeParams } from './shelfShake';
import type { BodySpec, PhysicsParams, Surfaces, TrayWorld } from './tray';
import { initRapier } from './tray';
import { physicsFromData } from './params';

/** Параметры качки из данных: motion.shake (style.json) + shake.z_* (config.json). */
export function shelfShakeFromData(): ShelfShakeParams {
  const s = style.motion.shake;
  const c = config.shake;
  return { duration_ms: s.duration_ms, period_ms: s.period_ms, amp_x_px: s.amp_x_px, amp_y_px: s.amp_y_px, z_amp_px: c.z_amp_px, z_period_ms: c.z_period_ms, z_saw_k: c.z_saw_k, z_dir: c.z_dir, px_per_u: style.geometry.px_per_u };
}

/** Геометрия стеллажа в системе ящика по данным. `board` и `side` — bounds_u из catalog.json (physics про каталог не знает). */
export function tierGeomFromData(tiers: number, boardBounds: { min: [number, number, number]; max: [number, number, number] }, liftU = 0): TierGeom {
  const G = style.geometry;
  return buildTierGeom({
    tiers,
    px_per_u: G.px_per_u,
    tier_pitch_px: G.tier_pitch_px,
    board_px: G.board_px,
    board_bounds: boardBounds,
    inner_w_px: G.shelf_inner_w_px,
    back_z_shelf: -(style.render3d.depth_u.shelf_front - 2),
    z_offset_u: config.tray.z_offset_u,
    shelf_front_u: style.render3d.depth_u.shelf_front,
    wall_u: config.tray.wall_u,
    lift_u: liftU,
  });
}

export interface FallItem extends BodySpec {
  tier: number;
  x: number;
  back: number;
}

export interface FallStats {
  /** вышли сами (перешли в ящик телом с яруса) */
  self: number;
  /** снято с яруса страховкой B */
  insured: number;
  /** одновременно не спящих тел (ярус + ящик), максимум */
  maxDynamic: number;
  tierStepMsSamples: number[];
}

/** Падение с ярусов: мир ярусов + мир ящика. Режим не знает про ориентацию: включается вызывающим на время встряски. */
export class FallSession {
  readonly tiers: TierWorld;
  readonly stats: FallStats = { self: 0, insured: 0, maxDynamic: 0, tierStepMsSamples: [] };
  private readonly shake = shelfShakeFromData();
  private insuranceDone = false;
  private specs = new Map<number, FallItem>();
  active = false;
  private acc = 0;

  constructor(readonly tray: TrayWorld, ph: PhysicsParams, surf: Surfaces, geom: TierGeom) {
    this.tiers = new TierWorld(ph, geom, surf);
  }

  /** Поставить предметы на ярусы спящими (при открытии уровня, после «Вернуть»). */
  place(items: FallItem[]): void {
    this.tiers.clear();
    this.specs = new Map(items.map((i) => [i.id, i]));
    for (const it of items) this.addOne(it);
  }

  addOne(it: FallItem): void {
    this.specs.set(it.id, it);
    this.tiers.addItem({ spec: it, tier: it.tier, x: it.x, back: it.back, z: slotCenterZ(it, it.back, style.render3d.depth_u.book_spine, config.tray.z_offset_u) });
  }

  /** Игрок взял предмет с яруса: тело удалено. */
  removeOne(id: number): void {
    this.tiers.remove(id);
    this.specs.delete(id);
  }

  begin(): void {
    this.stats.self = 0;
    this.stats.insured = 0;
    this.stats.maxDynamic = 0;
    this.stats.tierStepMsSamples.length = 0;
    this.insuranceDone = false;
    this.acc = 0;
    this.active = true;
    this.tiers.begin();
  }

  /** Все тела с ярусов ушли (сами или страховкой) и ярус остановлен. */
  get tiersEmpty(): boolean {
    return this.tiers.bodies.size === 0;
  }

  /** Один шаг 1/hz обоих миров. Возвращает смещение стеллажа (u) для сцены. */
  step(): [number, number, number] {
    if (!this.active) return [0, 0, 0];
    const t = this.tiers.clockMs + 1000 / this.tiers.hz;
    const [dx, dy] = shelfXY(t, this.shake);
    const dz = shelfZ(t, this.shake);
    this.tiers.setShelfOffset(dx, dy, dz);
    const t0 = performance.now();
    this.tiers.step();
    this.stats.tierStepMsSamples.push(performance.now() - t0);
    for (const d of this.tiers.departed()) {
      const spec = this.specs.get(d.id)!;
      this.tiers.remove(d.id);
      this.tray.adopt(spec, d.p, d.q, d.v, d.w);
      this.stats.self++;
    }
    if (!this.insuranceDone && this.tiers.clockMs >= config.shake.fall_ms) {
      this.insuranceDone = true;
      for (const id of this.tiers.stuck()) {
        const spec = this.specs.get(id)!;
        this.tiers.remove(id);
        this.tray.scheduleRelease(spec, this.tray.clockMs, spec.x); // правило B (tray.release.*)
        this.stats.insured++;
      }
    }
    if (this.insuranceDone && this.tiersEmpty) {
      this.tiers.stop();
      this.active = false;
    }
    const dyn = this.tiers.dynamicCount() + this.tray.awakeCount();
    if (dyn > this.stats.maxDynamic) this.stats.maxDynamic = dyn;
    return [dx, dy, dz];
  }

  /** Кадр: dtMs — реальное время; шаг 1/hz с накоплением, оба мира в такт. Возвращает число шагов. */
  advance(dtMs: number): number {
    const dt = 1000 / this.tiers.hz;
    this.acc += Math.min(dtMs, 100);
    let n = 0;
    while (this.acc >= dt && n < 8) {
      this.acc -= dt;
      this.step();
      this.tray.step();
      n++;
    }
    if (n === 8) this.acc = 0;
    return n;
  }

  dispose(): void {
    this.tiers.dispose();
  }
}

export async function makeFallSession(tray: TrayWorld, geom: TierGeom): Promise<FallSession> {
  await initRapier();
  const { ph, surf } = physicsFromData();
  return new FallSession(tray, ph, surf, geom);
}
